import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { colors, contrastRatio, palette, statusTones } from "../src/index";

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/tokens.css"), "utf8");
const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

describe("design tokens", () => {
  it("uses the approved brand palette exactly", () => {
    expect(palette).toEqual({
      grape: "#6845DB",
      lime: "#D9F76C",
      peach: "#FF897D",
      blue: "#BDE7FA",
      canvas: "#FFFDF7",
      ink: "#25213D",
      lavender: "#E7DDFB",
      mutedInk: "#625D74",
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
