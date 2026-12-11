import type { Metadata } from "next";
import Link from "next/link";
import { PERMITTED_SUPPORT, PROHIBITED_SUPPORT, SUBJECT_CATEGORIES, calculateFees, DEFAULT_BUYER_FEE_BPS, DEFAULT_TALENT_FEE_BPS, formatMoney } from "@afterclass/core";
import { Arrow, Books, Building, Chat, Idea, Laptop, Rosette, Smile, Spark, Sticker, Together } from "@/components/brand/brand";
import { ParticleField } from "@/components/marketing/particle-field";
import { ExampleArt } from "@/components/marketing/solution-visuals";
import { ButtonLink } from "@/components/ui/primitives";
import { SOLUTION_CATEGORIES } from "@/content/solutions";

export const metadata: Metadata = {
  title: { absolute: "AfterClass — University is hard. Doing it alone shouldn't be your only option." },
  description:
    "Find your people, connect with verified experts, learn new skills and make the most of student life. Free community, legitimate learning support and a workspace for educational partners.",
  alternates: { canonical: "/" },
};

const organisationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "AfterClass",
  slogan: "Student life is better together.",
  description:
    "A community-led student services marketplace connecting adult learners, verified educational partners and qualified specialists for legitimate learning support.",
};

export default function HomePage() {
  const example = calculateFees(5000, { talentFeeBps: DEFAULT_TALENT_FEE_BPS, buyerFeeBps: DEFAULT_BUYER_FEE_BPS });
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organisationJsonLd) }} />

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-band text-white">
        <ParticleField />
        <div className="relative mx-auto grid max-w-content items-center gap-10 px-5 pb-16 pt-10 sm:px-8 sm:pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:pb-24">
        <div>
          <Sticker color="lime" tilt={-3}>
            Student life is better together
          </Sticker>
          <h1 className="mt-6 text-[2.6rem] font-bold leading-[1.02] tracking-[-0.035em] sm:text-[3.6rem] lg:text-[4.25rem]">
            University is hard. Doing it <span className="squiggle squiggle-peach"><span className="text-shimmer">alone</span></span> shouldn&rsquo;t be your only option.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-white/90 sm:text-xl">
            Find your people, connect with experts, learn new skills and make the most of student life.
          </p>
          <div className="mt-8 flex flex-wrap gap-3.5">
            <ButtonLink href="/explore">Find your support</ButtonLink>
            <ButtonLink href="/community" variant="lime">
              Join the community
            </ButtonLink>
          </div>
          <p className="mt-4 flex flex-wrap gap-x-6 text-[0.9375rem]">
            <Link href="/talent" className="link inline-block py-2.5">
              Become an expert
            </Link>
            <Link href="/partners" className="link inline-block py-2.5">
              Explore AfterClass Partners
            </Link>
          </p>
        </div>

        {/* A collage of the four things you can do here. Decorative; the same content follows as text below. */}
        <div aria-hidden data-tilt className="tilt relative mx-auto h-[22rem] w-full max-w-md sm:h-[26rem]">
          <div className="float-a absolute left-0 top-6 w-[58%] rounded-xl border-[1.5px] border-ink bg-peach p-5 text-ink shadow-sticker" style={{ ["--tilt" as string]: "-3deg" }}>
            <Chat className="h-20 w-auto" />
            <p className="mt-3 font-display text-lg font-bold leading-tight">Ask the room. Someone has been stuck there too.</p>
          </div>
          <div className="float-b absolute right-0 top-0 w-[46%] rounded-xl border-[1.5px] border-ink bg-blue p-4 text-ink shadow-sticker" style={{ ["--tilt" as string]: "3deg" }}>
            <Laptop className="h-16 w-auto" />
            <p className="mt-2 font-display font-bold leading-tight">Learn it properly, at your pace.</p>
          </div>
          <div className="float-b absolute bottom-0 left-[8%] w-[50%] rounded-xl border-[1.5px] border-ink bg-white p-4 text-ink shadow-sticker" style={{ ["--tilt" as string]: "2deg", animationDelay: "-3s" }}>
            <div className="flex items-center gap-3">
              <Rosette className="h-11 w-11" />
              <p className="font-display font-bold leading-tight">Experts whose credentials we check.</p>
            </div>
          </div>
          <div className="float-a absolute bottom-10 right-[2%] w-[40%] rounded-xl border-[1.5px] border-ink bg-lime p-4 text-ink shadow-sticker" style={{ ["--tilt" as string]: "-6deg", animationDelay: "-2s" }}>
            <Together className="h-14 w-auto" />
            <p className="mt-2 font-display font-bold leading-tight">Find your people.</p>
          </div>
          <Spark className="float-slow absolute right-[38%] top-[36%] h-12 w-12" fill="#FFE2CF" />
          <Smile className="absolute -left-3 bottom-24 h-12 w-12 -rotate-12" />
        </div>
        </div>
      </section>

      {/* ── Subjects strip: a moving list of what people learn here (from the real catalogue) ── */}
      <section aria-label="Subjects you can learn" className="border-b border-line py-5">
        <div className="marquee" tabIndex={0} aria-label="Subjects on AfterClass. Hover or focus to pause.">
          <ul className="marquee-track px-5" style={{ animationDuration: "110s" }}>
            {[0, 1].flatMap((copy) =>
              SUBJECT_CATEGORIES.flatMap((category): ReadonlyArray<{ slug: string; name: string }> => category.subjects).map((subject) => (
                <li
                  key={`${copy}-${subject.slug}`}
                  aria-hidden={copy === 1 ? true : undefined}
                  className="whitespace-nowrap rounded-lg border border-ink bg-white px-4 py-2 text-sm font-bold"
                >
                  {subject.name}
                </li>
              )),
            )}
          </ul>
        </div>
      </section>

      {/* ── Beyond tutoring: AfterClass Solutions ──────────────────────────── */}
      <section aria-labelledby="solutions" className="mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid items-end gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="max-w-2xl">
            <p className="eyebrow text-grape-deep">Beyond tutoring</p>
            <h2 id="solutions" className="mt-3 text-[2rem] font-bold sm:text-[2.6rem]">
              Learn it with an expert, or <span className="text-shimmer">get it built</span> end to end.
            </h2>
            <p className="mt-4 text-lg text-muted-ink">
              The same verified specialists deliver complete projects for businesses and professionals: websites and SaaS, dashboards and data
              pipelines, AI, cybersecurity, research analysis in Python and R, finance, project management and 3D.
            </p>
          </div>
          <ButtonLink href="/solutions">Explore AfterClass Solutions</ButtonLink>
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 [perspective:1400px]">
          {SOLUTION_CATEGORIES.slice(0, 6).map((category, index) => (
            <li key={category.id}>
              <Link href={`/solutions#explore`} data-tilt className={`tilt flex h-full flex-col rounded-xl border border-ink p-5 no-underline ${{ lime: "bg-lime", blue: "bg-blue", peach: "bg-peach", lavender: "bg-lavender" }[category.accent]}`}>
                <ExampleArt visual={(["dashboard", "code", "shield", "chart", "flow", "cube"] as const)[index]!} />
                <h3 className="mt-4 text-xl font-bold">{category.name}</h3>
                <p className="mt-1.5">{category.tagline}</p>
                <p className="mt-3 text-sm font-bold">{category.services.slice(0, 3).map((service) => service.name).join(" · ")}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* ── The ecosystem ───────────────────────────────────────────────── */}
      <section aria-labelledby="ecosystem" className="border-y border-line bg-white">
        <div className="mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
          <div className="max-w-2xl">
            <p className="eyebrow text-grape-deep">One ecosystem</p>
            <h2 id="ecosystem" className="mt-3 text-[2rem] font-bold sm:text-[2.6rem]">
              Community brings you in. Expertise helps you grow.
            </h2>
            <p className="mt-4 text-lg text-muted-ink">
              AfterClass is more than a tutoring site. It is a free student community, a marketplace of verified specialists and a workspace for
              the educational businesses that support learners.
            </p>
          </div>

          <div className="mt-10 grid gap-4 lg:grid-cols-12">
            <Link href="/community" className="group rounded-xl border-[1.5px] border-ink bg-peach p-6 no-underline transition-transform hover:-translate-y-0.5 sm:p-8 lg:col-span-7 lg:row-span-2">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="eyebrow">AfterClass Community</p>
                  <h3 className="mt-2 text-[1.75rem] font-bold leading-tight sm:text-[2rem]">A common room that is always open</h3>
                </div>
                <Chat className="hidden h-24 w-auto shrink-0 sm:block" />
              </div>
              <p className="mt-4 max-w-lg text-lg">
                Subject communities, the Student Lounge, study groups and office hours with verified experts. Free, moderated, and yours whether or
                not you ever book a session.
              </p>
              <ul className="mt-6 flex flex-wrap gap-2">
                {["Student Lounge", ...SUBJECT_CATEGORIES.map((c) => c.name)].map((name) => (
                  <li key={name} className="rounded-md border border-ink bg-white px-3 py-1.5 text-sm font-bold">
                    {name}
                  </li>
                ))}
              </ul>
              <p className="mt-6 font-bold underline decoration-2 underline-offset-4 group-hover:no-underline">See the communities →</p>
            </Link>

            <Link href="/explore" className="group rounded-xl border-[1.5px] border-ink bg-lime p-6 no-underline transition-transform hover:-translate-y-0.5 lg:col-span-5">
              <p className="eyebrow">AfterClass Marketplace</p>
              <h3 className="mt-2 text-2xl font-bold leading-tight">Describe what you want to learn. Compare proposals. Choose.</h3>
              <p className="mt-3">Every request is reviewed, every price is shown in full before you pay.</p>
              <p className="mt-4 font-bold underline decoration-2 underline-offset-4 group-hover:no-underline">Find an expert →</p>
            </Link>

            <Link href="/talent" className="group rounded-xl border-[1.5px] border-ink bg-lavender p-6 no-underline transition-transform hover:-translate-y-0.5 lg:col-span-5">
              <div className="flex items-start gap-4">
                <Rosette className="h-12 w-12 shrink-0" fill="#FFFFFF" />
                <div>
                  <p className="eyebrow">AfterClass Talent</p>
                  <h3 className="mt-2 text-2xl font-bold leading-tight">Teach what you know and keep 80% of what you charge</h3>
                </div>
              </div>
              <p className="mt-3">For tutors, graduates, lecturers and practitioners. Verified on evidence, not on sign-up.</p>
              <p className="mt-4 font-bold underline decoration-2 underline-offset-4 group-hover:no-underline">Become an expert →</p>
            </Link>

            <Link href="/partners" className="group flex flex-col gap-5 rounded-xl border-[1.5px] border-ink bg-blue p-6 no-underline transition-transform hover:-translate-y-0.5 sm:flex-row sm:items-center sm:p-8 lg:col-span-12">
              <Building className="h-24 w-auto shrink-0" />
              <div>
                <p className="eyebrow">AfterClass Partners</p>
                <h3 className="mt-2 text-2xl font-bold leading-tight sm:text-[1.75rem]">Reliable specialist capacity for educational businesses</h3>
                <p className="mt-2 max-w-3xl">
                  Tutoring agencies, language schools and training providers arrange verified specialists for their own authorised learners, with a
                  team workspace, organisation invoices and the same integrity standards as everyone else.
                </p>
                <p className="mt-4 font-bold underline decoration-2 underline-offset-4 group-hover:no-underline">Explore AfterClass Partners →</p>
              </div>
            </Link>
          </div>

          <div className="mt-8 rounded-xl border border-dashed border-line-strong p-5 sm:p-6">
            <p className="font-display font-bold">Growing with you</p>
            <p className="mt-1 text-muted-ink">
              We are starting with community, marketplace, talent and partners. These follow once the foundations are proven:
            </p>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["AfterClass Learn", "Workshops and original learning resources."],
                ["AfterClass Careers", "CV feedback, interview practice and mentoring."],
                ["AfterClass Student Life", "Study tools, events and campus benefits."],
                ["AfterClass Plus", "Optional memberships, only if they earn their keep."],
              ].map(([name, detail]) => (
                <li key={name} className="rounded-lg bg-grape-wash p-4">
                  <p className="flex items-center gap-2 font-bold">
                    {name}
                    <span className="rounded-full border border-line-strong px-2 py-0.5 text-xs font-bold text-muted-ink">Later</span>
                  </p>
                  <p className="mt-1 text-sm text-muted-ink">{detail}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────────────── */}
      <section aria-labelledby="how" className="mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <p className="eyebrow text-grape-deep">How it works</p>
            <h2 id="how" className="mt-3 text-[2rem] font-bold sm:text-[2.6rem]">
              From &ldquo;I&rsquo;m stuck&rdquo; to &ldquo;I get it&rdquo;
            </h2>
          </div>
          <Arrow className="hidden h-14 w-auto lg:block" />
        </div>
        <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Say what you want to understand", "Post a learning request in a few minutes: the topic, your level, your budget and what your course allows.", "bg-lime"],
            ["We check it is real learning", "A person on our team reviews every request before any expert sees it. Unclear ones get a question, not a guess.", "bg-peach"],
            ["Compare proposals side by side", "Verified specialists explain how they would teach you, how long it takes and what it costs, fees included.", "bg-blue"],
            ["Learn, then confirm", "Meet online, do the work yourself with their guidance, and confirm the session. Your expert is paid only after that.", "bg-lavender"],
          ].map(([title, detail, tone], index) => (
            <li key={title} className="relative">
              <span className={`flex h-12 w-12 items-center justify-center rounded-md border-[1.5px] border-ink font-display text-xl font-bold ${tone} ${index % 2 ? "rotate-3" : "-rotate-3"}`}>
                {index + 1}
              </span>
              <h3 className="mt-4 text-xl font-bold">{title}</h3>
              <p className="mt-2 text-muted-ink">{detail}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10">
          <ButtonLink href="/how-it-works" variant="secondary">
            See the full journey
          </ButtonLink>
        </div>
      </section>

      {/* ── Integrity ───────────────────────────────────────────────────── */}
      <section aria-labelledby="integrity" className="bg-band text-white">
        <div className="mx-auto grid max-w-content gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <Idea className="h-20 w-auto" />
            <h2 id="integrity" className="mt-5 text-[2rem] font-bold sm:text-[2.6rem]">
              Help that respects <span className="text-lime">your own work</span>
            </h2>
            <p className="mt-4 text-lg text-white/85">
              We teach, coach and explain. We do not do the work for you. That is how you actually learn it, and it is the only kind of support
              we allow from anyone on AfterClass, including our business partners.
            </p>
            <p className="mt-6">
              <Link href="/academic-integrity" className="font-bold text-lime underline decoration-2 underline-offset-4 hover:no-underline">
                Read the Academic Integrity Policy
              </Link>
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border-[1.5px] border-lime bg-white/5 p-6">
              <h3 className="font-display text-lg font-bold text-lime">What you can get help with</h3>
              <ul className="mt-4 space-y-3">
                {PERMITTED_SUPPORT.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lime text-xs font-bold text-ink">
                      ✓
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border-[1.5px] border-peach bg-white/5 p-6">
              <h3 className="font-display text-lg font-bold text-peach">What we will never do</h3>
              <ul className="mt-4 space-y-3">
                {PROHIBITED_SUPPORT.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-peach text-xs font-bold text-ink">
                      ✕
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── Three ways in ───────────────────────────────────────────────── */}
      <section aria-labelledby="paths" className="mx-auto max-w-content px-5 py-16 sm:px-8 sm:py-20">
        <h2 id="paths" className="max-w-2xl text-[2rem] font-bold sm:text-[2.6rem]">
          Wherever you are starting from
        </h2>
        <div className="mt-10 divide-y divide-line border-y border-line">
          {[
            {
              icon: <Books className="h-16 w-auto" />,
              who: "Students",
              line: "Get unstuck, and find people who get it.",
              detail: "Join a subject community for free. When you want one-to-one help, post a request and choose from proposals with the price shown in full.",
              cta: "For students",
              href: "/students",
              action: { label: "Create a free account", href: "/register" },
            },
            {
              icon: <Rosette className="h-16 w-auto" fill="#E2F0E6" />,
              who: "Talent",
              line: "Share what you know. Be paid fairly for it.",
              detail: "Apply with your qualifications, get verified by a person, then propose on requests that match your skills. Free to join, no bidding fees.",
              cta: "For talent",
              href: "/talent",
              action: { label: "Apply to teach", href: "/register?as=talent" },
            },
            {
              icon: <Building className="h-16 w-auto" />,
              who: "Business partners",
              line: "Add specialist capacity without adding headcount.",
              detail: "Verified organisations arrange tutoring for their authorised learners, coordinate bookings as a team and receive organisation invoices.",
              cta: "For partners",
              href: "/partners",
              action: { label: "Apply as an organisation", href: "/register?as=partner" },
            },
          ].map((path) => (
            <div key={path.who} className="grid items-center gap-5 py-8 md:grid-cols-[6rem_minmax(0,1fr)_auto]">
              <div aria-hidden>{path.icon}</div>
              <div>
                <p className="eyebrow text-grape-deep">{path.who}</p>
                <h3 className="mt-1.5 text-2xl font-bold">{path.line}</h3>
                <p className="mt-2 max-w-2xl text-muted-ink">{path.detail}</p>
              </div>
              <div className="flex flex-wrap gap-3 md:flex-col md:items-stretch">
                <ButtonLink href={path.action.href}>{path.action.label}</ButtonLink>
                <ButtonLink href={path.href} variant="quiet">
                  {path.cta} →
                </ButtonLink>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Fees in the open ─────────────────────────────────────────────── */}
      <section aria-labelledby="fees" className="border-y border-line bg-white">
        <div className="mx-auto grid max-w-content items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2">
          <div>
            <p className="eyebrow text-grape-deep">Pricing</p>
            <h2 id="fees" className="mt-3 text-[2rem] font-bold sm:text-[2.4rem]">
              No surprises at checkout
            </h2>
            <p className="mt-4 text-lg text-muted-ink">
              Joining is free. The community is free. Experts set their own price, and you see every fee before you commit. Posting a request and
              sending a proposal cost nothing.
            </p>
            <div className="mt-6">
              <ButtonLink href="/pricing" variant="secondary">
                How pricing and fees work
              </ButtonLink>
            </div>
          </div>
          <div className="rounded-xl border-[1.5px] border-ink bg-canvas p-6 shadow-sticker sm:p-8">
            <p className="font-display font-bold">Example: a {formatMoney(example.baseMinor)} session</p>
            <dl className="mt-4 space-y-3">
              <div className="flex items-baseline justify-between gap-4">
                <dt>Session price, set by the expert</dt>
                <dd className="font-bold">{formatMoney(example.baseMinor)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt>AfterClass service fee (5%)</dt>
                <dd className="font-bold">{formatMoney(example.buyerFeeMinor)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t-[1.5px] border-ink pt-3 text-lg">
                <dt className="font-bold">You pay</dt>
                <dd className="font-display font-bold">{formatMoney(example.totalMinor)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 text-muted-ink">
                <dt>Your expert receives (after 20% commission)</dt>
                <dd className="font-bold text-ink">{formatMoney(example.talentNetMinor)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-sm text-muted-ink">Proposed launch fees, before any applicable taxes. Payments are in a test mode until launch.</p>
          </div>
        </div>
      </section>

      {/* ── Closing ─────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-content px-5 pt-16 sm:px-8 sm:pt-20">
        <div className="relative overflow-hidden rounded-xl border-[1.5px] border-ink bg-grape px-6 py-12 text-white sm:px-12 sm:py-16">
          <Spark className="absolute -right-4 -top-4 h-24 w-24 rotate-12" />
          <Together className="absolute -bottom-6 right-16 hidden h-28 w-auto md:block" />
          <h2 className="max-w-2xl text-[2rem] font-bold leading-tight sm:text-[2.8rem]">You don&rsquo;t have to figure it all out by yourself.</h2>
          <p className="mt-4 max-w-xl text-lg text-white/90">Create a free account and say hello in the Student Lounge. Take it from there, at your own pace.</p>
          <div className="mt-8 flex flex-wrap gap-3.5">
            <ButtonLink href="/register" variant="lime">
              Join AfterClass free
            </ButtonLink>
            <Link href="/explore" className="btn border-white bg-transparent text-white hover:bg-white/10">
              Browse experts first
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
