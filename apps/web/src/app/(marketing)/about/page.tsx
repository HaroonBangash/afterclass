import type { Metadata } from "next";
import Link from "next/link";
import { MINIMUM_AGE, SUBJECT_CATEGORIES } from "@afterclass/core";
import { Smile, Spark, Together } from "@/components/brand/brand";
import { SectionTitle, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "About AfterClass",
  description:
    "AfterClass is a community-led student services ecosystem: a free community, a marketplace of verified experts and a workspace for educational partners. Where it came from, what it believes and what stage it is at.",
  alternates: { canonical: "/about" },
};

const PHILOSOPHY = [
  { line: "Community brings people in.", detail: "A place to belong is worth coming back to even when you are not buying anything. So the community is free, and stays free.", tone: "bg-peach" },
  { line: "Expertise creates value.", detail: "The help that matters comes from people who know the subject and can teach it. So experts are verified on evidence.", tone: "bg-lavender" },
  { line: "The marketplace generates revenue.", detail: "We earn a fee when a paid session is completed, and from nothing else. So our income depends on sessions actually helping.", tone: "bg-lime" },
  { line: "Trust keeps the ecosystem together.", detail: "Students, experts and partners all rely on the same rules being applied to everyone. So people, not software, make the decisions that matter.", tone: "bg-blue" },
];

export default function AboutPage() {
  return (
    <>
      <header className="mx-auto max-w-content px-5 pb-6 pt-12 sm:px-8 sm:pt-16">
        <p className="eyebrow text-grape-deep">About AfterClass</p>
        <div className="mt-3 grid items-end gap-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,3fr)]">
          <h1 className="text-[2.5rem] font-bold leading-[1.02] tracking-[-0.035em] sm:text-[4rem]">
            We are building the place students go <span className="squiggle squiggle-peach">after class.</span>
          </h1>
          <div aria-hidden className="relative hidden h-36 lg:block">
            <Together className="absolute bottom-0 right-0 h-28 w-auto" />
            <Spark className="float-slow absolute left-4 top-0 h-12 w-12" />
          </div>
        </div>
        <p className="mt-7 max-w-3xl text-xl text-muted-ink">
          University asks a lot, and much of the hard part happens when the lecture is over: the concept that did not land, the method nobody explained, the feeling that everyone else has it
          figured out. AfterClass exists so that nobody has to work through that alone.
        </p>
      </header>

      <Wrap as="section" className="py-12">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <SectionTitle eyebrow="What we are" title="An ecosystem, not just a tutoring site" />
          </div>
          <div className="space-y-4 text-lg">
            <p>
              AfterClass combines four things that usually live in separate places: a student community, a marketplace where you can compare proposals from specialists, a professional network for
              the people who teach, and a workspace for educational businesses that arrange support for their own learners.
            </p>
            <p className="text-muted-ink">
              They share one account, one set of rules and one standard: this is legitimate learning support. We teach, coach and explain. We do not complete assessed work, sit exams, impersonate
              anyone or invent research, and nobody can route such a request through a partner organisation to get around that.
            </p>
          </div>
        </div>
      </Wrap>

      <section aria-labelledby="philosophy" className="border-y border-line bg-white">
        <Wrap className="py-14 sm:py-16">
          <SectionTitle id="philosophy" eyebrow="What we believe" title="Four sentences we build from" />
          <ol className="mt-9 grid gap-4 md:grid-cols-2">
            {PHILOSOPHY.map((item, index) => (
              <li key={item.line} className={`rounded-xl border-[1.5px] border-ink p-6 sm:p-7 ${item.tone} ${index % 3 === 0 ? "md:-rotate-[0.6deg]" : "md:rotate-[0.6deg]"}`}>
                <p className="font-display text-2xl font-bold leading-tight">{item.line}</p>
                <p className="mt-3">{item.detail}</p>
              </li>
            ))}
          </ol>
        </Wrap>
      </section>

      <Wrap as="section" className="grid gap-10 py-14 sm:py-16 lg:grid-cols-2">
        <div>
          <SectionTitle eyebrow="Where we are" title="Early, and saying so" />
          <p className="mt-4 text-lg text-muted-ink">We would rather tell you exactly what stage this is at than dress it up.</p>
          <dl className="mt-7 divide-y divide-line border-y border-line">
            {[
              ["Stage", "Pre-launch. The product is built and being tested; it is not yet open to the public for paid sessions."],
              ["First market", "The United Kingdom, in pounds sterling. Other countries will follow only after their own legal and payment checks."],
              ["Who it is for", `Adults aged ${MINIMUM_AGE} and over.`],
              ["Launch subjects", `${SUBJECT_CATEGORIES.map((category) => category.name).join("; ")}.`],
              ["Payments", "A clearly labelled simulated provider, so no real money moves yet. A regulated payment provider will be in place before launch."],
              ["Policies", "Drafted and published here as templates. They have not yet been reviewed by lawyers and are not yet in force."],
              ["Name", "AfterClass is a working name while trademark and domain checks are completed."],
            ].map(([term, value]) => (
              <div key={term} className="grid gap-1 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-5">
                <dt className="font-bold">{term}</dt>
                <dd className="text-muted-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="space-y-5">
          <div className="rounded-xl border-[1.5px] border-ink bg-band p-6 text-white sm:p-8">
            <Smile className="h-12 w-12" />
            <h2 className="mt-4 text-2xl font-bold">Things you will not find on this site</h2>
            <ul className="mt-4 space-y-2.5 text-white/90">
              {[
                "Invented testimonials or reviews. Reviews come only from completed, paid sessions.",
                "User counts, success rates or growth figures we cannot stand behind.",
                "University logos or any suggestion that an institution endorses us.",
                "Promises about grades. Nobody honest can make them.",
              ].map((item) => (
                <li key={item} className="flex gap-3">
                  <span aria-hidden className="font-bold text-peach">
                    ✕
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border-[1.5px] border-ink bg-lime p-6 sm:p-8">
            <h2 className="text-2xl font-bold">What comes later</h2>
            <p className="mt-2">
              Workshops and original resources (AfterClass Learn), career support (Careers), study tools and student events (Student Life) and optional memberships (Plus). Each one waits until the
              foundations have earned it.
            </p>
          </div>
        </div>
      </Wrap>

      <Wrap as="section">
        <div className="grid gap-6 rounded-xl border-[1.5px] border-ink bg-grape p-6 text-white sm:p-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="max-w-2xl">
            <h2 className="text-[1.75rem] font-bold sm:text-[2.25rem]">Student life is better together.</h2>
            <p className="mt-2 text-lg text-white/90">Have a look around, or tell us what you think we are getting wrong.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register" variant="lime">
              Join free
            </ButtonLink>
            <Link href="/contact" className="btn border-white bg-transparent text-white hover:bg-white/10">
              Contact us
            </Link>
          </div>
        </div>
      </Wrap>
    </>
  );
}
