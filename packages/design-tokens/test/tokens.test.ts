import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { colors, contrastRatio, palette, statusTones } from "../src/index";

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/tokens.css"), "utf8");
const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

describe("design tokens", () => {
  it("uses the approved Aurora palette exactly (owner decision D-040)", () => {
    expect(palette).toEqual({
      grape: "#2EE694",
      lime: "#0B4A38",
      peach: "#3B2C7A",
      blue: "#0E3F5E",
      canvas: "#060D17",
      ink: "#EAFFF6",
      lavender: "#15293A",
      mutedInk: "#9FB9B2",
    });
  });

  it("the web theme (tokens.css) carries the same colour values as the TypeScript tokens", () => {
    for (const [name, value] of Object.entries(colors)) {
      expect(css, name).toContain(`--color-${kebab(name)}: ${value};`);
    }
  });

  it("every text/background pairing used by the design system meets WCAG AA (4.5:1)", () => {
    const pairs: Array<[string, string, string]> = [
      ["ink on canvas", colors.ink, colors.canvas],
      ["ink on white", colors.ink, colors.white],
      ["muted ink on canvas", colors.mutedInk, colors.canvas],
      ["muted ink on white", colors.mutedInk, colors.white],
      ["muted ink on lavender", colors.mutedInk, colors.lavender],
      ["white on grape (primary button)", colors.white, colors.grape],
      ["white on grape-deep (pressed)", colors.white, colors.grapeDeep],
      ["grape on canvas (links)", colors.grape, colors.canvas],
      ["grape-deep on lavender", colors.grapeDeep, colors.lavender],
      ["grape-deep on grape-wash", colors.grapeDeep, colors.grapeWash],
      ["ink on lime", colors.ink, colors.lime],
      ["ink on peach", colors.ink, colors.peach],
      ["ink on blue", colors.ink, colors.blue],
      ["ink on lavender", colors.ink, colors.lavender],
      ["white on ink", colors.white, colors.ink],
      ["lime on ink", colors.lime, colors.ink],
      ["grape on white (links on cards)", colors.grape, colors.white],
      ["grape on lavender", colors.grape, colors.lavender],
      ["muted ink on grape-wash", colors.mutedInk, colors.grapeWash],
      ["ink on soft tints", colors.ink, colors.limeSoft],
      ["ink on peach-soft", colors.ink, colors.peachSoft],
      ["ink on blue-soft", colors.ink, colors.blueSoft],
      ["lime on grape (wordmark on primary)", colors.lime, colors.grape],
    ];
    for (const tone of Object.values(statusTones)) pairs.push(["status label", tone.text, tone.background]);
    for (const [label, foreground, background] of pairs) {
      expect(contrastRatio(foreground, background), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("input borders meet the 3:1 non-text contrast requirement", () => {
    expect(contrastRatio(colors.lineStrong, colors.white)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colors.grapeDeep, colors.canvas)).toBeGreaterThanOrEqual(3);
  });
});
