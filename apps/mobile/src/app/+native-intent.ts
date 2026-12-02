import { toNativeRoute } from "@/lib/links";

/**
 * Incoming links: `afterclass://…` and (once universal/app links are configured
 * for the production domain) the website's own URLs. Web paths are rewritten to
 * their native screen; anything already native passes through unchanged.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return toNativeRoute(path) ?? path;
  } catch {
    return "/";
  }
}
