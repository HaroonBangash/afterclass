/**
 * Runtime configuration. Development and test get safe local defaults so the
 * project runs with no paid services; production refuses to start if a secret
 * is missing or still set to a development default.
 */

export type RuntimeEnv = "development" | "test" | "production";

export interface Config {
  env: RuntimeEnv;
  appUrl: string;
  databaseUrl: string;
  databaseOwnerUrl: string | null;
  /** 32-byte key for encrypting MFA secrets at rest and signing private file links. */
  encryptionKey: Buffer;
  session: { ttlDays: number; staffTtlHours: number; cookieName: string };
  /** log2(N) for scrypt password hashing. 15 in production; lowered only for the test suite. */
  passwordCostLog2: number;
  mail: {
    adapter: "console" | "smtp";
    from: string;
    smtpUrl: string | null;
    /** Stores a copy of outgoing mail in `dev_mailbox`. Forced off in production. */
    devMailbox: boolean;
  };
  payments: {
    provider: "simulated";
    simulatedWebhookSecret: string;
  };
  automation: {
    /** Where signed domain events are delivered (an n8n webhook). Events queue until this is set. */
    webhookUrl: string | null;
    signingSecret: string;
  };
  storageDir: string;
  /** Salt for hashing IP addresses before they are stored with a session. */
  ipHashSalt: string;
}

const DEV_DEFAULTS = {
  databaseUrl: "postgres://afterclass_app:local_app_password@127.0.0.1:54329/afterclass",
  databaseOwnerUrl: "postgres://afterclass_owner:local_owner_password@127.0.0.1:54329/afterclass",
  testDatabaseUrl: "postgres://afterclass_app:local_app_password@127.0.0.1:54329/afterclass_test",
  testDatabaseOwnerUrl: "postgres://afterclass_owner:local_owner_password@127.0.0.1:54329/afterclass_test",
  // 32 bytes, hex. Local development only: production must supply its own.
  encryptionKey: "6c6f63616c2d6465762d6b65792d6e6f742d666f722d70726f64756374696f6e",
  simulatedWebhookSecret: "local_simulated_webhook_secret_change_me",
  automationSigningSecret: "local_automation_signing_secret_change_me",
  ipHashSalt: "local_ip_hash_salt_change_me",
} as const;

export const DEV_APP_DB_PASSWORD = "local_app_password";

function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

function resolveEnv(): RuntimeEnv {
  const explicit = readEnv("AFTERCLASS_ENV");
  if (explicit === "production" || explicit === "test" || explicit === "development") return explicit;
  if (process.env.NODE_ENV === "production") return "production";
  if (process.env.NODE_ENV === "test") return "test";
  return "development";
}

function requireSecret(env: RuntimeEnv, name: string, devDefault: string): string {
  const value = readEnv(name);
  if (env === "production") {
    if (!value) throw new Error(`Missing required environment variable ${name}`);
    if (value === devDefault || /change_me|local_/i.test(value)) {
      throw new Error(`${name} is still set to a development default; set a real secret for production`);
    }
    return value;
  }
  return value ?? devDefault;
}

let cached: Config | null = null;

export function loadConfig(): Config {
  if (cached) return cached;
  const env = resolveEnv();

  const databaseUrl =
    readEnv("DATABASE_URL") ?? (env === "test" ? DEV_DEFAULTS.testDatabaseUrl : env === "development" ? DEV_DEFAULTS.databaseUrl : "");
  if (!databaseUrl) throw new Error("Missing required environment variable DATABASE_URL");

  const databaseOwnerUrl =
    readEnv("DATABASE_OWNER_URL") ??
    (env === "test" ? DEV_DEFAULTS.testDatabaseOwnerUrl : env === "development" ? DEV_DEFAULTS.databaseOwnerUrl : null);

  const keyHex = requireSecret(env, "APP_ENCRYPTION_KEY", DEV_DEFAULTS.encryptionKey);
  if (!/^[0-9a-f]{64}$/i.test(keyHex)) {
    throw new Error("APP_ENCRYPTION_KEY must be 64 hexadecimal characters (32 bytes). Generate one with: openssl rand -hex 32");
  }

  const mailAdapter = readEnv("MAIL_ADAPTER") === "smtp" ? "smtp" : "console";
  if (env === "production" && mailAdapter !== "smtp") {
    throw new Error("MAIL_ADAPTER must be 'smtp' in production: the console adapter does not deliver email");
  }
  const smtpUrl = readEnv("SMTP_URL") ?? null;
  if (mailAdapter === "smtp" && !smtpUrl) throw new Error("SMTP_URL is required when MAIL_ADAPTER=smtp");

  const appUrl = (readEnv("APP_URL") ?? "http://localhost:3000").replace(/\/+$/, "");
  if (env === "production" && !appUrl.startsWith("https://")) {
    throw new Error("APP_URL must be an https:// address in production");
  }

  const paymentsProvider = readEnv("PAYMENTS_PROVIDER") ?? "simulated";
  if (paymentsProvider !== "simulated") {
    throw new Error(
      `PAYMENTS_PROVIDER=${paymentsProvider} is not available. Only the clearly labelled 'simulated' provider exists until a payment provider is approved (see docs/DECISION_REGISTER.md).`,
    );
  }

  cached = {
    env,
    appUrl,
    databaseUrl,
    databaseOwnerUrl,
    encryptionKey: Buffer.from(keyHex, "hex"),
    session: {
      ttlDays: Number(readEnv("SESSION_TTL_DAYS") ?? 30),
      staffTtlHours: Number(readEnv("STAFF_SESSION_TTL_HOURS") ?? 12),
      cookieName: "ac_session",
    },
    passwordCostLog2: env === "test" ? 10 : 15,
    mail: {
      adapter: mailAdapter,
      from: readEnv("MAIL_FROM") ?? "AfterClass <hello@afterclass.invalid>",
      smtpUrl,
      devMailbox: env !== "production" && readEnv("DEV_MAILBOX") !== "0",
    },
    payments: {
      provider: "simulated",
      simulatedWebhookSecret: requireSecret(env, "SIMULATED_PAYMENTS_WEBHOOK_SECRET", DEV_DEFAULTS.simulatedWebhookSecret),
    },
    automation: {
      webhookUrl: readEnv("AUTOMATION_WEBHOOK_URL") ?? null,
      signingSecret: requireSecret(env, "AUTOMATION_SIGNING_SECRET", DEV_DEFAULTS.automationSigningSecret),
    },
    storageDir: readEnv("STORAGE_DIR") ?? ".data/storage",
    ipHashSalt: requireSecret(env, "IP_HASH_SALT", DEV_DEFAULTS.ipHashSalt),
  };
  return cached;
}

/** Test helper: forget the cached configuration after changing process.env. */
export function resetConfigForTests(): void {
  cached = null;
}
