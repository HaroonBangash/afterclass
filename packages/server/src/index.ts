/**
 * @afterclass/server — public surface.
 *
 * Node.js only. Import domain services from here in server components, server
 * actions, route handlers, the worker and tests. Never import this package
 * from client components or from the mobile app.
 */
import { loadConfig } from "./config";
import { handleApiRequest } from "./http/router";
import { registerRoutes } from "./http/routes";
import { setWebhookDispatcher } from "./modules/payments";
import { SIMULATED_SIGNATURE_HEADER } from "./providers/simulated";

export * as admin from "./modules/admin";
export * as automation from "./modules/automation";
export * as bookings from "./modules/bookings";
export * as community from "./modules/community";
export * as fees from "./modules/fees";
export * as files from "./modules/files";
export * as identity from "./modules/identity";
export * as messaging from "./modules/messaging";
export * as moderation from "./modules/moderation";
export * as organisations from "./modules/organisations";
export * as payments from "./modules/payments";
export * as projects from "./modules/projects";
export * as requests from "./modules/requests";
export * as support from "./modules/support";
export * as talent from "./modules/talent";
export * as verification from "./modules/verification";
export * as notifications from "./notify";
export * as simulated from "./providers/simulated";

export { loadConfig, resetConfigForTests, type Config } from "./config";
export {
  hasStaffPermission,
  isStaff,
  loadActor,
  membershipOf,
  requireActive,
  requireAuthenticated,
  requireOrg,
  requireStaff,
  requireVerified,
  type Actor,
  type ActorMembership,
} from "./context";
export { closeDb, getPool, q, tx } from "./db";
export { clientIp } from "./http/client-ip";
export { listRoutes, parseCookies, sessionCookie, clearSessionCookie } from "./http/router";
export { sessionSummary, workspacesFor } from "./http/routes";
export { audit, getAllSettings, getSetting, listTransitions, rateLimit } from "./platform";
export { runWorkerTick } from "./worker";

let initialised = false;

function init(): void {
  if (initialised) return;
  initialised = true;
  registerRoutes();
  // The simulated provider "calls" our real webhook route, so signature verification and
  // de-duplication run exactly as they would for an external provider.
  setWebhookDispatcher(async (provider, body, signature) => {
    const response = await handleApiRequest(
      new Request(`${loadConfig().appUrl}/api/v1/webhooks/payments/${provider}`, {
        method: "POST",
        headers: { "content-type": "application/json", [SIMULATED_SIGNATURE_HEADER]: signature },
        body,
      }),
    );
    if (!response.ok) throw new Error(`Webhook endpoint responded ${response.status}`);
  });
}

/** Handles one v1 API request. Mounted by Next.js at /api/v1 and called directly by tests. */
export async function api(request: Request): Promise<Response> {
  init();
  return handleApiRequest(request);
}

/** Ensures routes and the webhook dispatcher are wired for code paths that do not go through `api()`. */
export function ensureServerInitialised(): void {
  init();
}
