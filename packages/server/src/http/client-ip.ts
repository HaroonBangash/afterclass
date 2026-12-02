/**
 * The client address, for rate limiting and the session list.
 *
 * X-Forwarded-For is a list that every proxy appends to, and its left-hand entries are
 * whatever the caller chose to send. Reading the first entry (as most examples do) lets
 * anyone pick their own address and walk around per-address limits. We therefore count
 * in from the RIGHT by the number of proxies we actually run (TRUSTED_PROXY_HOPS):
 * that entry was written by our own proxy and cannot be forged by the caller.
 *
 * With TRUSTED_PROXY_HOPS=0 forwarding headers are ignored and the address is unknown;
 * per-address limits then share one bucket, which is strict but safe.
 */
import { isIP } from "node:net";
import { loadConfig } from "../config";

export function clientIp(header: (name: string) => string | null | undefined, hops: number = loadConfig().trustedProxyHops): string | null {
  if (hops <= 0) return null;
  const forwarded = (header("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  let candidate: string | null = null;
  if (forwarded.length >= hops) candidate = forwarded[forwarded.length - hops] ?? null;
  else if (forwarded.length === 0) candidate = header("x-real-ip")?.trim() ?? null;
  // Fewer entries than proxies means the chain is not what we deployed: trust nothing.
  if (!candidate) return null;
  // Strip an IPv4 port or IPv6 brackets some proxies add.
  const bare = candidate.replace(/^\[([^\]]+)\](:\d+)?$/, "$1").replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1");
  return isIP(bare) ? bare : null;
}
