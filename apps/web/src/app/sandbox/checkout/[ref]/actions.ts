"use server";

import { redirect } from "next/navigation";
import { ensureServerInitialised, payments, simulated } from "@afterclass/server";

/**
 * Plays the simulated provider's part: records the outcome in the provider's
 * own books and delivers its signed webhook to /api/v1/webhooks/payments/simulated.
 * Nothing here touches a booking directly — only the verified webhook does.
 */
export async function completeSandboxCheckout(formData: FormData): Promise<void> {
  ensureServerInitialised();
  const ref = String(formData.get("ref") ?? "");
  const outcome = formData.get("outcome") === "success" ? "success" : "failure";
  if (!/^cs_sim_[A-Za-z0-9_-]{10,}$/.test(ref)) redirect("/app");
  const session = await simulated.getSimulatedCheckout(ref);
  if (!session) redirect("/app");
  await simulated.completeSimulatedCheckout(ref, outcome);
  await payments.deliverProviderWebhooks();
  // Opened from the mobile app: stay on the provider page, which offers a link back into the app.
  if (formData.get("app") === "1") redirect(`/sandbox/checkout/${ref}?app=1`);
  redirect(`${session.returnUrl}?payment=${outcome === "success" ? "confirming" : "declined"}`);
}
