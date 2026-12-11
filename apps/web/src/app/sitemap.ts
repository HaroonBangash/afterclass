import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { q } from "@afterclass/server";
import { GUIDES } from "@/content/guides";
import { HELP_ARTICLES } from "@/content/help";

const STATIC_ROUTES: Array<{ path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }> = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/explore", priority: 0.9, changeFrequency: "daily" },
  { path: "/solutions", priority: 0.9, changeFrequency: "monthly" },
  { path: "/services", priority: 0.8, changeFrequency: "daily" },
  { path: "/community", priority: 0.8, changeFrequency: "weekly" },
  { path: "/how-it-works", priority: 0.8, changeFrequency: "monthly" },
  { path: "/students", priority: 0.8, changeFrequency: "monthly" },
  { path: "/talent", priority: 0.8, changeFrequency: "monthly" },
  { path: "/partners", priority: 0.8, changeFrequency: "monthly" },
  { path: "/pricing", priority: 0.7, changeFrequency: "monthly" },
  { path: "/resources", priority: 0.7, changeFrequency: "weekly" },
  { path: "/about", priority: 0.5, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.6, changeFrequency: "monthly" },
  { path: "/help", priority: 0.6, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.4, changeFrequency: "monthly" },
  { path: "/academic-integrity", priority: 0.5, changeFrequency: "monthly" },
  { path: "/community-guidelines", priority: 0.4, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "monthly" },
  { path: "/terms", priority: 0.3, changeFrequency: "monthly" },
  { path: "/register", priority: 0.5, changeFrequency: "monthly" },
];

/**
 * Static pages, guides and help articles are always listed. Verified expert profiles and
 * published services are added when the database is reachable; if it is not, the sitemap
 * still returns the static entries rather than failing.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const entries: MetadataRoute.Sitemap = [
    ...STATIC_ROUTES.map((route) => ({ url: `${base}${route.path === "/" ? "" : route.path}`, changeFrequency: route.changeFrequency, priority: route.priority })),
    ...GUIDES.map((guide) => ({ url: `${base}/resources/${guide.slug}`, lastModified: guide.updated, changeFrequency: "monthly" as const, priority: 0.6 })),
    ...HELP_ARTICLES.map((article) => ({ url: `${base}/help/${article.slug}`, changeFrequency: "monthly" as const, priority: 0.4 })),
  ];

  // Everything below is request-time: the build never needs a database.
  await connection();
  try {
    const experts = await q<{ account_id: string; updated_at: string }>(
      `SELECT t.account_id, t.updated_at FROM talent_profiles t JOIN accounts a ON a.id = t.account_id
        WHERE t.verification_status = 'approved' AND a.status = 'active' ORDER BY t.verified_at DESC NULLS LAST LIMIT 2000`,
    );
    const services = await q<{ id: string; updated_at: string }>(
      `SELECT l.id, l.updated_at FROM service_listings l JOIN talent_profiles t ON t.account_id = l.talent_id JOIN accounts a ON a.id = t.account_id
        WHERE l.state = 'published' AND t.verification_status = 'approved' AND a.status = 'active' ORDER BY l.updated_at DESC LIMIT 2000`,
    );
    entries.push(
      ...experts.map((expert) => ({ url: `${base}/experts/${expert.account_id}`, lastModified: expert.updated_at, changeFrequency: "weekly" as const, priority: 0.6 })),
      ...services.map((service) => ({ url: `${base}/services/${service.id}`, lastModified: service.updated_at, changeFrequency: "weekly" as const, priority: 0.6 })),
    );
  } catch (error) {
    console.error("[sitemap] database unavailable; returning static entries only:", (error as Error).message);
  }
  return entries;
}
