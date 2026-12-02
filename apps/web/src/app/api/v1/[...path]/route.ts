/**
 * Mounts the framework-neutral v1 API (packages/server/src/http) under /api/v1.
 * The mobile app, automation and browser code all talk to this one surface.
 */
import { api } from "@afterclass/server";

const handler = (request: Request): Promise<Response> => api(request);

export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };
