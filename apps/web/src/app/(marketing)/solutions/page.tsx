import type { Metadata } from "next";
import Link from "next/link";
import { ParticleField } from "@/components/marketing/particle-field";
import { SolutionDemo } from "@/components/marketing/solution-demo";
import { ServiceExplorer } from "@/components/marketing/service-explorer";
import { ExampleArt, Orbit } from "@/components/marketing/solution-visuals";
import { ButtonLink } from "@/components/ui/primitives";
import { EXAMPLE_PROJECTS, SOLUTION_CATEGORIES, SOLUTION_SKILLS, SOLUTION_STEPS } from "@/content/solutions";

export const metadata: Metadata = {
  title: "AfterClass Solutions — post your problem, get it solved by verified experts",
  description:
    "Post what you need in plain words and verified specialists come to you: websites and SaaS, dashboards, data engineering, machine learning and AI, cybersecurity, research analysis in Python and R, finance, project management and 3D.",
  alternates: { canonical: "/solutions" },
};

/** This page is about delivered solutions, so the learning practice is left out here. */
const PRACTICES = SOLUTION_CATEGORIES.filter((category) => category.id !== "learning");
const LEARNING_ONLY = new Set(SOLUTION_CATEGORIES.filter((category) => category.id === "learning").flatMap((category) => category.services.flatMap((service) => [service.name, ...service.tools])));
const SKILLS = SOLUTION_SKILLS.filter((skill) => !LEARNING_ONLY.has(skill));
const half = Math.ceil(SKILLS.length / 2);
const SKILL_ROWS = [SKILLS.slice(0, half), SKILLS.slice(half)];

export default function SolutionsPage() {
  return (
    <>
      {/* ── Hero: living network + 3D orbit ─────────────────────────────── */}
      <section className="relative overflow-hidden bg-band text-white">
        <ParticleField />
        <div className="relative mx-auto grid max-w-content items-center gap-8 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3 py-1.5 text-sm font-bold">
              <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-lime" />
              AfterClass Solutions
            </p>
            <h1 className="mt-6 text-[2.6rem] font-bold leading-[1.02] tracking-[-0.035em] sm:text-[3.6rem] lg:text-[4.2rem]">
              Post your problem. <span className="text-shimmer">Verified experts</span> build the solution.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/90 sm:text-xl">
              Websites and SaaS, dashboards and AI, cybersecurity, research analysis, finance and 3D. Tell us what you need in one sentence, and the
              right specialists come to you with ideas, portfolios and quotes.
            </p>
            <div className="mt-8 flex flex-wrap gap-3.5">
              <ButtonLink href="/app/projects">Post your project, free</ButtonLink>
              <ButtonLink href="#demo" variant="lime">
                See how it works
              </ButtonLink>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-white/90">
              <li>✓ Free to post</li>
              <li>✓ Every specialist verified by our team</li>
              <li>✓ You own everything delivered</li>
            </ul>
          </div>
          <Orbit categories={PRACTICES} />
        </div>
      </section>

      {/* ── Skills wall: two rows moving in opposite directions ────────── */}
      <section aria-label="Skills our specialists offer" className="space-y-3 border-b border-line py-6">
        {SKILL_ROWS.map((row, rowIndex) => (
          <div key={rowIndex} className="marquee" tabIndex={0} aria-label={rowIndex === 0 ? "Skills, part one. Hover or focus to pause." : "Skills, part two. Hover or focus to pause."}>
            {/* Slow enough to read: roughly 30 pixels a second. */}
            <ul className={rowIndex === 1 ? "marquee-track reverse px-5" : "marquee-track px-5"} style={{ animationDuration: `${Math.round(row.length * 4.5)}s` }}>
              {[0, 1].flatMap((copy) =>
                row.map((skill) => (
                  <li
                    key={`${copy}-${skill}`}
                    aria-hidden={copy === 1 ? true : undefined}
                    className={`whitespace-nowrap rounded-lg border border-ink px-4 py-2 text-sm font-bold ${rowIndex === 0 ? "bg-white" : "bg-lime"}`}
                  >
                    {skill}
                  </li>
                )),
              )}
            </ul>
          </div>
        ))}
      </section>

      {/* ── Live demo of the project board ─────────────────────────────── */}
      <section id="demo" aria-labelledby="demo-title" className="mx-auto max-w-content scroll-mt-24 px-5 py-16 sm:px-8 sm:py-20">
        <p className="eyebrow text-grape-deep">How it works</p>
        <h2 id="demo-title" className="mt-3 max-w-3xl text-[2rem] font-bold sm:text-[2.6rem]">
          Post it like a tweet. Experts slide into your inbox.
        </h2>
        <p className="mt-4 max-w-2xl text-lg text-muted-ink">
          No long briefs, no forms. Say what you need, and verified specialists message you with questions, portfolios and quotes. You pick who to
          work with.
        </p>
        <div className="mt-10">
          <SolutionDemo />
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/app/projects">Post your project, free</ButtonLink>
          <ButtonLink href="/talent" variant="secondary">
            I&rsquo;m a specialist: find work
          </ButtonLink>
        </div>
      </section>

      {/* ── Interactive catalogue ───────────────────────────────────────── */}
      <section id="explore" className="scroll-mt-24 border-y border-line bg-white">
        <div className="mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
          <p className="eyebrow text-grape-deep">What we build</p>
          <h2 className="mt-3 max-w-3xl text-[2rem] font-bold sm:text-[2.6rem]">Six practices. Hundreds of skills. One place to start.</h2>
          <p className="mt-4 max-w-2xl text-lg text-muted-ink">Choose an area to see what our specialists deliver and the tools they work with.</p>
          <div className="mt-10">
            <ServiceExplorer categories={PRACTICES} />
          </div>
        </div>
      </section>

      {/* ── Example projects ────────────────────────────────────────────── */}
      <section className="mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
        <p className="eyebrow text-grape-deep">Example projects</p>
        <h2 className="mt-3 max-w-3xl text-[2rem] font-bold sm:text-[2.6rem]">What a finished project looks like</h2>
        <p className="mt-4 max-w-2xl text-lg text-muted-ink">
          These are <strong className="text-ink">illustrative examples</strong> of the kind of work our specialists deliver, with a typical scope and
          timeline. They are not past client projects: real case studies will appear here with our clients&rsquo; permission.
        </p>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 [perspective:1400px]">
          {EXAMPLE_PROJECTS.map((project) => (
            <li key={project.title}>
              <article data-tilt className="tilt flex h-full flex-col rounded-xl border border-ink bg-white p-5">
                <ExampleArt visual={project.visual} />
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-lavender px-2 py-0.5 text-xs font-bold">{project.category}</span>
                  <span className="rounded-md border border-ink px-2 py-0.5 text-xs font-bold">Example project</span>
                </div>
                <h3 className="mt-3 text-xl font-bold">{project.title}</h3>
                <p className="mt-2 text-muted-ink">{project.brief}</p>
                <ul className="mt-4 space-y-1.5 text-[0.9375rem]">
                  {project.delivers.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span aria-hidden className="font-bold text-grape-deep">
                        ✓
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5 text-sm">
                  <span className="font-bold">{project.stack.join(" · ")}</span>
                  <span className="text-muted-ink">{project.timeline}</span>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </section>

      {/* ── How a project runs ─────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-band text-white">
        <ParticleField density={0.6} />
        <div className="relative mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
          <p className="eyebrow text-lime">How a project runs</p>
          <h2 className="mt-3 max-w-3xl text-[2rem] font-bold sm:text-[2.6rem]">From brief to handover, with no surprises</h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-5">
            {SOLUTION_STEPS.map((step, index) => (
              <li key={step.title} className="rounded-xl border border-ink bg-white/10 p-5">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-lime font-display text-lg font-bold text-ink">{index + 1}</span>
                <h3 className="mt-4 text-lg font-bold">{step.title}</h3>
                <p className="mt-2 text-white/90">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Integrity and trust ────────────────────────────────────────── */}
      <section className="mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-xl border border-ink bg-white p-6">
            <h3 className="text-lg font-bold">Verified people, not anonymous freelancers</h3>
            <p className="mt-2 text-muted-ink">Every specialist is approved by our team on evidence of their qualifications and experience before they can take work.</p>
          </div>
          <div className="rounded-xl border border-ink bg-white p-6">
            <h3 className="text-lg font-bold">Scope and price before work starts</h3>
            <p className="mt-2 text-muted-ink">You see what will be delivered, by when and for how much before you commit. You own what you pay for.</p>
          </div>
          <div className="rounded-xl border border-ink bg-white p-6">
            <h3 className="text-lg font-bold">Honest about academic work</h3>
            <p className="mt-2 text-muted-ink">
              We build for businesses, organisations and professionals. We never complete coursework, dissertations, exams or anything else
              submitted for assessment —{" "}
              <Link href="/academic-integrity" className="link">
                our integrity policy
              </Link>{" "}
              applies to every project.
            </p>
          </div>
        </div>

        <div className="relative mt-10 overflow-hidden rounded-xl bg-band p-8 text-white sm:p-12">
          <ParticleField density={0.5} />
          <div className="relative grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              <h2 className="text-[1.9rem] font-bold leading-tight sm:text-[2.4rem]">Got a problem worth solving? Post it today.</h2>
              <p className="mt-3 max-w-2xl text-lg text-white/90">One sentence is enough. Verified specialists will message you, usually within a day.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/app/projects">Post your project, free</ButtonLink>
              <ButtonLink href="/contact?topic=project" variant="lime">
                Talk to our team
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
