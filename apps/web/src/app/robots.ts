import type { MetadataRoute } from "next";

/** Public pages are indexable; signed-in areas, the API and development tools are not. */
export default function robots(): MetadataRoute.Robots {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/app/",
          "/ops/",
          "/api/",
          "/sandbox/",
          "/dev/",
          "/login",
          "/register/check-email",
          "/verify-email",
          "/forgot-password",
          "/reset-password",
          "/mfa",
          "/staff-invite",
          "/invite",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
