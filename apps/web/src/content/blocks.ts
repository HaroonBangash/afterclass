/**
 * A tiny structured-content format for help articles, learning guides and
 * policy text. Keeping content as data (not JSX) means it can be searched,
 * listed in the sitemap and rendered consistently.
 *
 * Inline text supports [label](/path) links, **bold**, *italic* and `code`.
 */
export type Block =
  | { type: "p"; text: string }
  | { type: "h2"; text: string }
  | { type: "h3"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  /** A short highlighted aside. */
  | { type: "note"; title?: string; text: string }
  /** A worked example, shown in a framed box. */
  | { type: "example"; title: string; lines: string[] }
  /** Something that still needs a decision from a qualified professional. Policy drafts only. */
  | { type: "open"; text: string };

export const p = (text: string): Block => ({ type: "p", text });
export const h2 = (text: string): Block => ({ type: "h2", text });
export const h3 = (text: string): Block => ({ type: "h3", text });
export const ul = (...items: string[]): Block => ({ type: "ul", items });
export const ol = (...items: string[]): Block => ({ type: "ol", items });
export const note = (text: string, title?: string): Block => ({ type: "note", text, title });
export const example = (title: string, ...lines: string[]): Block => ({ type: "example", title, lines });
export const open = (text: string): Block => ({ type: "open", text });

/** Plain text of a block list, for search and meta descriptions. */
export function blocksToText(blocks: readonly Block[]): string {
  const strip = (text: string) => text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*|\*|`/g, "");
  return blocks
    .map((block) => {
      switch (block.type) {
        case "ul":
        case "ol":
          return block.items.map(strip).join(" ");
        case "example":
          return `${block.title} ${block.lines.map(strip).join(" ")}`;
        default:
          return strip(block.text);
      }
    })
    .join(" ");
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
