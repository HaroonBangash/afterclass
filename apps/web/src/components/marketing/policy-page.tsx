import Link from "next/link";
import { BlockContents, Blocks } from "@/components/marketing/blocks";
import { DraftBanner, Wrap } from "@/components/marketing/parts";
import { POLICIES, type PolicyDraft } from "@/content/policies";

/** Shared layout for the four policy drafts: unmissable draft banner, contents, text, and the other policies. */
export function PolicyPage({ policy }: { policy: PolicyDraft }) {
  const openItems = policy.body.filter((block) => block.type === "open").length;
  const others = Object.values(POLICIES).filter((item) => item.key !== policy.key);
  return (
    <>
      <DraftBanner version={policy.version} />
      <Wrap className="py-10 sm:py-14">
        <p className="eyebrow text-grape-deep">Policies</p>
        <h1 className="mt-3 max-w-3xl text-[2.25rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[3rem]">{policy.title}</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-ink">{policy.summary}</p>
        <p className="mt-4 text-sm font-semibold">
          Version {policy.version} · {openItems} open {openItems === 1 ? "item" : "items"} awaiting legal review, marked in the text
        </p>

        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <Blocks blocks={policy.body} />
          <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
            <BlockContents blocks={policy.body} label="In this policy" />
            <nav aria-label="Other policies" className="rounded-lg border border-line bg-white p-5">
              <p className="eyebrow text-muted-ink">Other policies</p>
              <ul className="mt-3 space-y-2 text-[0.9375rem]">
                {others.map((item) => (
                  <li key={item.key}>
                    <Link href={item.path} className="font-semibold text-ink no-underline hover:underline">
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>
        </div>
      </Wrap>
    </>
  );
}
