/** npm run dev:worker — runs background jobs on a fixed interval until interrupted. */
import { assertRuntimeRole, closeDb } from "../db";
import { runWorkerTick } from "../worker";

const intervalMs = Number(process.env.WORKER_INTERVAL_MS ?? 15_000);
let stopping = false;

async function loop(): Promise<void> {
  const role = await assertRuntimeRole();
  if (role.privileged) console.warn(`[worker] connected as privileged role "${role.role}" (allowed outside production only)`);
  console.log(`[worker] started; ticking every ${intervalMs / 1000}s`);
  while (!stopping) {
    const report = await runWorkerTick();
    const busy = Object.entries(report).filter(([, value]) => {
      if (typeof value === "number") return value > 0;
      if (value && typeof value === "object") return Object.values(value).some((v) => (typeof v === "number" ? v > 0 : Boolean(v)));
      return false;
    });
    if (busy.length > 0) console.log("[worker]", JSON.stringify(Object.fromEntries(busy)));
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  await closeDb();
  console.log("[worker] stopped");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
  });
}

loop().catch((error) => {
  console.error("[worker] fatal", error);
  process.exit(1);
});
