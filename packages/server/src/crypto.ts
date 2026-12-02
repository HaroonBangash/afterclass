/**
 * Cryptographic helpers built only on node:crypto.
 *  - opaque random tokens, stored as SHA-256 hashes
 *  - scrypt password hashing with per-password salt and self-describing parameters
 *  - AES-256-GCM for secrets at rest
 *  - HMAC-SHA256 signatures with timestamps (webhooks, automation events, file links)
 *  - RFC 6238 TOTP for staff multi-factor authentication
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { loadConfig } from "./config";

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/* ───────────── Passwords ───────────── */

const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;

function scryptAsync(password: string, salt: Buffer, costLog2: number): Promise<Buffer> {
  const N = 2 ** costLog2;
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      SCRYPT_KEYLEN,
      { N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 256 * N * SCRYPT_R },
      (error, derived) => (error ? reject(error) : resolve(derived)),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const costLog2 = loadConfig().passwordCostLog2;
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, costLog2);
  return `scrypt$${costLog2}$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, cost, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !cost || !salt || !hash) return false;
  const costLog2 = Number(cost);
  if (!Number.isInteger(costLog2) || costLog2 < 8 || costLog2 > 20) return false;
  const expected = Buffer.from(hash, "base64url");
  const derived = await scryptAsync(password, Buffer.from(salt, "base64url"), costLog2);
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

export function passwordNeedsRehash(stored: string): boolean {
  const cost = Number(stored.split("$")[1]);
  return !Number.isInteger(cost) || cost < loadConfig().passwordCostLog2;
}

/** A hash of a random value, used to spend the same time on unknown emails as on known ones. */
let dummyHash: Promise<string> | null = null;
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomToken());
  return dummyHash;
}

const COMMON_PASSWORDS = new Set([
  "password1234",
  "password12345",
  "123456789012",
  "1234567890123",
  "qwertyuiop12",
  "qwertyuiopas",
  "iloveyou1234",
  "letmein12345",
  "welcome12345",
  "afterclass123",
  "afterclass1234",
  "passwordpassword",
  "111111111111",
  "000000000000",
  "abcdefghijkl",
  "abcdefgh1234",
  "changeme1234",
  "administrator",
  "student12345",
  "university123",
]);

/** Returns a reason the password is unacceptable, or null if it is fine. */
export function passwordProblem(password: string, context: { email: string; displayName?: string }): string | null {
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return "That password is too common. Choose something harder to guess.";
  if (/^(.)\1+$/.test(password)) return "Use more than one repeated character.";
  const local = context.email.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && lower.includes(local)) return "Do not use your email address in your password.";
  return null;
}

/* ───────────── Encryption at rest ───────────── */

export function encryptSecret(plaintext: string): string {
  const key = loadConfig().encryptionKey;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function decryptSecret(payload: string): string {
  const [version, iv, tag, ciphertext] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("Unrecognised ciphertext format");
  const decipher = createDecipheriv("aes-256-gcm", loadConfig().encryptionKey, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

/* ───────────── Signatures ───────────── */

export function hmacHex(secret: string | Buffer, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/** Stripe-style signature header: `t=<unix seconds>,v1=<hex hmac of "t.body">`. */
export function signPayload(secret: string, body: string, timestampSeconds: number = Math.floor(Date.now() / 1000)): string {
  return `t=${timestampSeconds},v1=${hmacHex(secret, `${timestampSeconds}.${body}`)}`;
}

export type SignatureCheck = { ok: true } | { ok: false; reason: "malformed" | "expired" | "mismatch" };

export function verifySignedPayload(
  secret: string,
  body: string,
  header: string | null | undefined,
  toleranceSeconds = 300,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): SignatureCheck {
  if (!header) return { ok: false, reason: "malformed" };
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const index = part.indexOf("=");
      return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
    }),
  ) as Record<string, string | undefined>;
  const timestamp = Number(parts.t);
  const signature = parts.v1;
  if (!Number.isInteger(timestamp) || !signature || !/^[0-9a-f]{64}$/.test(signature)) {
    return { ok: false, reason: "malformed" };
  }
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return { ok: false, reason: "expired" };
  const expected = hmacHex(secret, `${timestamp}.${body}`);
  return safeEqual(expected, signature) ? { ok: true } : { ok: false, reason: "mismatch" };
}

/* ───────────── TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ───────────── */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    value = (value << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export const TOTP_STEP_SECONDS = 30;

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpStep(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
}

export function totpCode(secretBase32: string, step: number = totpStep()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", base32Decode(secretBase32)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) | (digest[offset + 1]! << 16) | (digest[offset + 2]! << 8) | digest[offset + 3]!;
  return String(binary % 1_000_000).padStart(6, "0");
}

/**
 * Accepts the current step ±1 for clock drift. Returns the matched step so the
 * caller can record it and refuse a replay of the same code.
 */
export function verifyTotp(secretBase32: string, code: string, lastUsedStep: number | null, nowMs: number = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = totpStep(nowMs);
  for (const step of [current, current - 1, current + 1]) {
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    if (safeEqual(totpCode(secretBase32, step), code)) return step;
  }
  return null;
}

export function totpUri(secretBase32: string, accountEmail: string, issuer = "AfterClass"): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = randomBytes(10);
    let code = "";
    for (let j = 0; j < 10; j += 1) {
      code += RECOVERY_ALPHABET[bytes[j]! % RECOVERY_ALPHABET.length];
      if (j === 4) code += "-";
    }
    codes.push(code);
  }
  return codes;
}
