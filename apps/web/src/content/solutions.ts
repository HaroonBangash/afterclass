/**
 * AfterClass Solutions — end-to-end project work by verified specialists (owner decision D-042).
 *
 * Two ways to work with an expert:
 *   - Learn it: tutoring, coaching and training (the original marketplace).
 *   - Get it built: a specialist (or a small team) delivers a finished piece of work for a
 *     business, organisation, startup or a professional's own project.
 *
 * Integrity boundary (unchanged): no project work that is, or forms part of, a student's
 * assessed work — essays, coursework, dissertations, theses, exams or graded projects.
 *
 * The example projects below are ILLUSTRATIONS of the kind of work on offer. They are not past
 * client engagements and the page must keep labelling them that way. Replace them with real,
 * consented case studies when there are some.
 */

export type SolutionAccent = "lime" | "blue" | "peach" | "lavender";

export interface SolutionCategory {
  id: string;
  name: string;
  tagline: string;
  accent: SolutionAccent;
  /** Short glyph shown in the 3D orbit and on cards. */
  glyph: string;
  services: Array<{ name: string; blurb: string; tools: string[] }>;
}

export const SOLUTION_CATEGORIES: SolutionCategory[] = [
  {
    id: "data-ai",
    name: "Data, AI & analytics",
    tagline: "From messy spreadsheets to models that earn their keep.",
    accent: "blue",
    glyph: "AI",
    services: [
      { name: "Dashboards & business intelligence", blurb: "Live dashboards your team actually opens: sales, operations, finance, marketing.", tools: ["Power BI", "Tableau", "Looker Studio", "Metabase"] },
      { name: "Data engineering", blurb: "Pipelines, warehouses and clean, trustworthy data flowing on a schedule.", tools: ["SQL", "dbt", "Airflow", "BigQuery", "Snowflake"] },
      { name: "Machine learning", blurb: "Forecasting, classification, recommendations and churn models, explained in plain English.", tools: ["Python", "scikit-learn", "XGBoost", "PyTorch"] },
      { name: "AI assistants & automation", blurb: "Chatbots on your own documents, document processing and workflow automation with human checks.", tools: ["LLM APIs", "RAG", "n8n", "Zapier"] },
      { name: "Databases", blurb: "Schema design, migrations, performance tuning and backups that actually restore.", tools: ["PostgreSQL", "MySQL", "SQL Server", "MongoDB"] },
      { name: "Analysis in Python & R", blurb: "Statistical analysis and reproducible reports for your organisation or your own research.", tools: ["Python", "R", "pandas", "tidyverse", "Quarto"] },
    ],
  },
  {
    id: "software",
    name: "Websites, apps & SaaS",
    tagline: "Idea to launched product, built properly.",
    accent: "lime",
    glyph: "</>",
    services: [
      { name: "Websites", blurb: "Fast, accessible marketing sites and online shops that rank and convert.", tools: ["Next.js", "WordPress", "Webflow", "Shopify"] },
      { name: "Web applications", blurb: "Customer portals, internal tools and booking systems with secure log-in.", tools: ["React", "Node.js", "Django", "Laravel"] },
      { name: "SaaS MVPs", blurb: "A first version of your product: accounts, billing, dashboards and an admin console.", tools: ["TypeScript", "PostgreSQL", "Stripe", "AWS"] },
      { name: "Mobile apps", blurb: "iOS and Android apps from one codebase, through to store submission.", tools: ["React Native", "Expo", "Flutter"] },
      { name: "APIs & integrations", blurb: "Connect your CRM, payments, accounting and spreadsheets so data moves itself.", tools: ["REST", "GraphQL", "Webhooks"] },
      { name: "UI/UX design", blurb: "Research, wireframes and polished interfaces people understand first time.", tools: ["Figma", "Design systems", "Prototyping"] },
    ],
  },
  {
    id: "security",
    name: "Cybersecurity",
    tagline: "Find the gaps before someone else does.",
    accent: "lavender",
    glyph: "SEC",
    services: [
      { name: "Security reviews", blurb: "A clear-eyed look at your website, cloud and processes, with a prioritised fix list.", tools: ["OWASP", "Cloud configuration", "Threat modelling"] },
      { name: "Penetration testing", blurb: "Authorised testing by certified specialists, with a written scope and report.", tools: ["Web apps", "APIs", "Networks"] },
      { name: "Hardening & monitoring", blurb: "Lock down servers and accounts, add backups, logging and alerting.", tools: ["Linux", "MFA", "SIEM basics"] },
      { name: "Compliance readiness", blurb: "Get ready for Cyber Essentials, ISO 27001 or GDPR reviews without the jargon.", tools: ["Policies", "Risk registers", "Evidence packs"] },
      { name: "Security awareness training", blurb: "Practical sessions that make phishing and password mistakes rarer.", tools: ["Workshops", "Phishing drills"] },
    ],
  },
  {
    id: "research",
    name: "Research & analysis",
    tagline: "Evidence you can stand behind.",
    accent: "peach",
    glyph: "R²",
    services: [
      { name: "Research design", blurb: "Questions, methods, sampling and ethics planned before a single response is collected.", tools: ["Mixed methods", "Sampling", "Ethics"] },
      { name: "Statistical analysis", blurb: "Regression, multilevel models, survival analysis and more, with code you can rerun.", tools: ["R", "Python", "SPSS", "Stata"] },
      { name: "Surveys & market research", blurb: "Questionnaires, fieldwork and findings that answer the business question.", tools: ["Qualtrics", "SurveyMonkey", "Segmentation"] },
      { name: "Qualitative analysis", blurb: "Interviews and focus groups coded, themed and turned into clear insight.", tools: ["NVivo", "Thematic analysis"] },
      { name: "Data visualisation & reporting", blurb: "Charts and reports a board can read in five minutes.", tools: ["ggplot2", "Plotly", "Datawrapper"] },
    ],
  },
  {
    id: "business",
    name: "Business, finance & projects",
    tagline: "MBA-level thinking, delivered practically.",
    accent: "lime",
    glyph: "£",
    services: [
      { name: "Accounting & bookkeeping", blurb: "Clean books, management accounts and month-end that closes on time.", tools: ["Xero", "QuickBooks", "Sage", "Excel"] },
      { name: "Financial modelling", blurb: "Three-statement models, budgets, forecasts and investor-ready scenarios.", tools: ["Excel", "Google Sheets", "Valuation"] },
      { name: "Strategy & business plans", blurb: "Market sizing, positioning and plans written by MBA and BBA specialists.", tools: ["Business plans", "Go-to-market", "Pricing"] },
      { name: "Project management", blurb: "Plans, risks and delivery rhythm for projects that keep slipping.", tools: ["Agile", "Scrum", "PRINCE2", "Jira"] },
      { name: "Process improvement", blurb: "Map how work really flows, remove waste and automate the boring parts.", tools: ["Lean", "Six Sigma", "Process mapping"] },
    ],
  },
  {
    id: "creative",
    name: "3D, design & media",
    tagline: "Make people stop scrolling.",
    accent: "blue",
    glyph: "3D",
    services: [
      { name: "3D modelling & rendering", blurb: "Product models, architectural visuals and assets ready for print or the web.", tools: ["Blender", "Cinema 4D", "SketchUp"] },
      { name: "3D animation & motion graphics", blurb: "Explainer animations, product reveals and social clips.", tools: ["Blender", "After Effects"] },
      { name: "Brand identity", blurb: "Logos, colour, type and guidelines that hold together everywhere.", tools: ["Illustrator", "Figma"] },
      { name: "Video & content", blurb: "Editing, captions and short-form content for launches and courses.", tools: ["Premiere Pro", "DaVinci Resolve"] },
    ],
  },
  {
    id: "learning",
    name: "Learning & team training",
    tagline: "Skills that stay after the session ends.",
    accent: "peach",
    glyph: "↗",
    services: [
      { name: "One-to-one tutoring", blurb: "Understand a topic properly with a verified expert, at your own pace.", tools: ["Statistics", "Programming", "Writing"] },
      { name: "Team workshops", blurb: "Hands-on training for your staff: Excel, Python, SQL, Power BI, AI tools.", tools: ["Workshops", "Bootcamps"] },
      { name: "Mentoring & career coaching", blurb: "Portfolio reviews, interview practice and a plan for what to learn next.", tools: ["Mentoring", "Interviews"] },
    ],
  },
];

/** Every skill named above, for the moving skills wall. */
export const SOLUTION_SKILLS: string[] = Array.from(
  new Set(SOLUTION_CATEGORIES.flatMap((category) => category.services.flatMap((service) => [service.name, ...service.tools]))),
);

export type ExampleVisual = "dashboard" | "code" | "shield" | "chart" | "cube" | "flow";

/** Illustrative example projects. NOT past client work: always shown with the "Example project" label. */
export const EXAMPLE_PROJECTS: Array<{
  title: string;
  category: string;
  visual: ExampleVisual;
  brief: string;
  delivers: string[];
  stack: string[];
  timeline: string;
}> = [
  {
    title: "Retail sales dashboard",
    category: "Data, AI & analytics",
    visual: "dashboard",
    brief: "A shop owner wants one screen showing daily sales, margins and stock running low across three branches.",
    delivers: ["Data model joining till, stock and supplier exports", "Power BI dashboard with drill-down by branch", "Automatic daily refresh and a handover session"],
    stack: ["Power BI", "SQL", "Excel"],
    timeline: "Typically 2–3 weeks",
  },
  {
    title: "Booking SaaS for a clinic",
    category: "Websites, apps & SaaS",
    visual: "code",
    brief: "A physiotherapy clinic wants patients to book and pay online, with reminders and a staff calendar.",
    delivers: ["Patient booking site with online payments", "Staff calendar and admin console", "Email and SMS reminders, accessible design"],
    stack: ["Next.js", "PostgreSQL", "Stripe"],
    timeline: "Typically 6–10 weeks",
  },
  {
    title: "Security health check for a startup",
    category: "Cybersecurity",
    visual: "shield",
    brief: "A ten-person startup is about to sign its first enterprise customer and needs to answer a security questionnaire honestly.",
    delivers: ["Review of cloud, code repositories and access", "Prioritised fix list with owners", "Evidence pack for the customer questionnaire"],
    stack: ["OWASP", "AWS", "MFA"],
    timeline: "Typically 1–2 weeks",
  },
  {
    title: "Customer survey analysis in R",
    category: "Research & analysis",
    visual: "chart",
    brief: "A charity has 4,000 survey responses and needs to know which services matter most to which groups.",
    delivers: ["Cleaned dataset and reproducible R scripts", "Segmentation and regression results", "Board-ready report with clear charts"],
    stack: ["R", "tidyverse", "Quarto"],
    timeline: "Typically 2–4 weeks",
  },
  {
    title: "3D product launch visuals",
    category: "3D, design & media",
    visual: "cube",
    brief: "A hardware startup needs photo-real renders and a short turntable animation before the product exists.",
    delivers: ["Accurate 3D model from CAD and sketches", "Ten studio renders in brand colours", "15-second turntable animation for social"],
    stack: ["Blender", "Cycles", "After Effects"],
    timeline: "Typically 2–3 weeks",
  },
  {
    title: "Financial model and project plan",
    category: "Business, finance & projects",
    visual: "flow",
    brief: "A founder raising a seed round needs a credible three-year model and a delivery plan investors can follow.",
    delivers: ["Three-statement model with scenarios", "Hiring and cash-runway plan", "Milestone roadmap with risks and owners"],
    stack: ["Excel", "Agile", "Jira"],
    timeline: "Typically 2–3 weeks",
  },
];

export const SOLUTION_STEPS = [
  { title: "Tell us the outcome", body: "Describe what you need in plain words. No jargon required." },
  { title: "We match the right people", body: "A verified specialist, or a small team for bigger builds, with a clear scope and quote." },
  { title: "Build in the open", body: "Regular check-ins and working previews, so there are no surprises at the end." },
  { title: "Deliver and hand over", body: "Finished work, documentation and a walkthrough so you own it fully." },
  { title: "Support and grow", body: "Fixes, improvements and training for your team when you need them." },
];
