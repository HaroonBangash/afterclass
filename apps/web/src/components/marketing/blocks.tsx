import Link from "next/link";
import type { ReactNode } from "react";
import { slugifyHeading, type Block } from "@/content/blocks";

/** Renders `[label](/path)` links, `**bold**`, `*italic*` and inline code inside otherwise plain text. */
export function Inline({ text }: { text: string }): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link;
      return href!.startsWith("/") ? (
        <Link key={index} href={href!} className="link">
          {label}
        </Link>
      ) : (
        <a key={index} href={href} className="link" rel="noopener noreferrer">
          {label}
        </a>
      );
    }
    const bold = /^\*\*([^*]+)\*\*$/.exec(part);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const italic = /^\*([^*]+)\*$/.exec(part);
    if (italic) return <em key={index}>{italic[1]}</em>;
    const code = /^`([^`]+)`$/.exec(part);
    if (code) {
      return (
        <code key={index} className="rounded bg-grape-wash px-1.5 py-0.5 text-[0.9em]">
          {code[1]}
        </code>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

/** Long-form content: guides, help articles and policy drafts. */
export function Blocks({ blocks }: { blocks: readonly Block[] }) {
  return (
    <div className="prose-afterclass max-w-reading text-[1.0625rem] leading-relaxed">
      {blocks.map((block, index) => {
        switch (block.type) {
          case "h2":
            return (
              <h2 key={index} id={slugifyHeading(block.text)} className="scroll-mt-24 font-bold">
                {block.text}
              </h2>
            );
          case "h3":
            return (
              <h3 key={index} className="font-bold">
                {block.text}
              </h3>
            );
          case "ul":
            return (
              <ul key={index}>
                {block.items.map((item) => (
                  <li key={item}>
                    <Inline text={item} />
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={index}>
                {block.items.map((item) => (
                  <li key={item}>
                    <Inline text={item} />
                  </li>
                ))}
              </ol>
            );
          case "note":
            return (
              <aside key={index} className="rounded-lg border-[1.5px] border-ink bg-lime-soft px-5 py-4">
                {block.title ? <p className="font-display font-bold">{block.title}</p> : null}
                <p className={block.title ? "mt-1" : undefined}>
                  <Inline text={block.text} />
                </p>
              </aside>
            );
          case "example":
            return (
              <figure key={index} className="rounded-lg border-[1.5px] border-ink bg-white px-5 py-4">
                <figcaption className="eyebrow text-grape-deep">{block.title}</figcaption>
                <div className="mt-2 space-y-1.5">
                  {block.lines.map((line) => (
                    <p key={line}>
                      <Inline text={line} />
                    </p>
                  ))}
                </div>
              </figure>
            );
          case "open":
            return (
              <aside key={index} className="rounded-lg border-[1.5px] border-dashed border-warning-ink bg-warning-soft px-5 py-4 text-warning-ink">
                <p className="eyebrow">Open item for legal review</p>
                <p className="mt-1">
                  <Inline text={block.text} />
                </p>
              </aside>
            );
          default:
            return (
              <p key={index}>
                <Inline text={block.text} />
              </p>
            );
        }
      })}
    </div>
  );
}

/** In-page contents list built from the h2 headings. */
export function BlockContents({ blocks, label = "On this page" }: { blocks: readonly Block[]; label?: string }) {
  const headings = blocks.filter((block): block is Extract<Block, { type: "h2" }> => block.type === "h2");
  if (headings.length < 3) return null;
  return (
    <nav aria-label={label} className="rounded-lg border border-line bg-white p-5">
      <p className="eyebrow text-muted-ink">{label}</p>
      <ol className="mt-3 space-y-2 text-[0.9375rem]">
        {headings.map((heading) => (
          <li key={heading.text}>
            <a href={`#${slugifyHeading(heading.text)}`} className="font-semibold text-ink no-underline hover:underline">
              {heading.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
