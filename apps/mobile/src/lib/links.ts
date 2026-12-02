/**
 * Maps web paths (used in notifications, emails and universal links) to the
 * equivalent native route, so "open the booking" lands on the booking screen
 * whichever device the link is opened on.
 */
const UUID = "[0-9a-fA-F-]{36}";

type Rule = [RegExp, (match: RegExpExecArray, query: string) => string];

const RULES: Rule[] = [
  [new RegExp(`^/app/(?:student|talent)/bookings/(${UUID})`), (m) => `/bookings/${m[1]}`],
  [new RegExp(`^/app/partner/(${UUID})/bookings/(${UUID})`), (m) => `/bookings/${m[2]}`],
  [new RegExp(`^/app/student/requests/(${UUID})`), (m) => `/requests/${m[1]}`],
  [new RegExp(`^/app/partner/(${UUID})/requests/(${UUID})`), (m) => `/requests/${m[2]}`],
  [new RegExp(`^/app/talent/opportunities/(${UUID})`), (m) => `/opportunities/${m[1]}`],
  [new RegExp(`^/app/(?:student|talent)/messages/(${UUID})`), (m) => `/conversations/${m[1]}`],
  [new RegExp(`^/app/partner/(${UUID})/messages/(${UUID})`), (m) => `/conversations/${m[2]}`],
  [new RegExp(`^/app/community/post/(${UUID})`), (m) => `/community/post/${m[1]}`],
  [/^\/app\/community\/events/, () => "/community/events"],
  [/^\/app\/community/, () => "/community"],
  [new RegExp(`^/app/support/(${UUID})`), (m) => `/support/${m[1]}`],
  [/^\/app\/support/, () => "/support"],
  [/^\/app\/talent\/proposals/, () => "/proposals"],
  [/^\/app\/talent\/earnings/, () => "/talent/earnings"],
  [/^\/app\/talent\/reviews/, () => "/talent-setup/reviews"],
  [/^\/app\/talent\/profile/, () => "/talent-setup/profile"],
  [/^\/app\/talent/, () => "/talent"],
  [new RegExp(`^/app/partner/(${UUID})/team`), (m) => `/org/${m[1]}/team`],
  [new RegExp(`^/app/partner/(${UUID})/invoices`), (m) => `/payments?orgId=${m[1]}`],
  [new RegExp(`^/app/partner/(${UUID})`), (m) => `/partner/${m[1]}`],
  [/^\/app\/student\/payments/, () => "/payments"],
  [/^\/app\/student/, () => "/student"],
  [/^\/app\/settings/, () => "/settings"],
  [/^\/app\/?$/, () => "/"],
  [/^\/invite/, (_m, query) => `/invite${query}`],
  [new RegExp(`^/experts/(${UUID})`), (m) => `/expert/${m[1]}`],
];

/** Returns a native route for a web path or URL, or null when there is no native equivalent. */
export function toNativeRoute(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  let path = pathOrUrl;
  const schemeEnd = path.indexOf("://");
  if (schemeEnd >= 0) {
    const rest = path.slice(schemeEnd + 3);
    if (pathOrUrl.startsWith("afterclass://")) {
      // afterclass://bookings/123 has no host: everything after the scheme is the path.
      path = `/${rest}`;
    } else {
      const slash = rest.indexOf("/");
      path = slash >= 0 ? rest.slice(slash) : "/";
    }
  }
  let query = "";
  const queryStart = path.indexOf("?");
  if (queryStart >= 0) {
    query = path.slice(queryStart);
    path = path.slice(0, queryStart);
  }
  if (!path.startsWith("/")) path = `/${path}`;
  for (const [pattern, build] of RULES) {
    const match = pattern.exec(path);
    if (match) return build(match, query);
  }
  return null;
}
