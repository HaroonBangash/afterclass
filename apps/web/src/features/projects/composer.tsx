"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton, TextArea } from "@/components/ui/form";
import { cx } from "@/lib/format";
import { postProjectAction } from "./actions";

const AREAS = [
  { value: "software", label: "Website / app" },
  { value: "data-ai", label: "Data & AI" },
  { value: "security", label: "Security" },
  { value: "research", label: "Research" },
  { value: "business", label: "Business & finance" },
  { value: "creative", label: "3D & design" },
  { value: "other", label: "Other" },
];

const PROMPTS = [
  "I need a web developer to build a booking site for my clinic…",
  "Looking for a Power BI expert to turn our Excel sales data into a dashboard…",
  "Need a security check of our online shop before launch…",
  "Want someone to analyse our customer survey in R and write up the findings…",
  "Need a Blender artist for five product renders…",
];

/** The "what's happening?" box: one plain-language post, with an optional area and budget. */
export function ProjectComposer({ name }: { name: string }) {
  const [area, setArea] = useState("");
  const [prompt] = useState(() => PROMPTS[Math.floor(Math.random() * PROMPTS.length)]!);
  return (
    <ActionForm action={postProjectAction} className="rounded-xl border border-ink bg-white p-5" resetOnSuccess>
      <TextArea
        name="body"
        label={`What do you need, ${name}?`}
        hint="Describe it the way you would to a friend. Specialists will message you."
        rows={4}
        maxLength={2000}
        placeholder={prompt}
        required
      />
      <input type="hidden" name="category" value={area} />
      <fieldset className="mt-4">
        <legend className="field-label">Area (optional)</legend>
        <div className="flex flex-wrap gap-2">
          {AREAS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={area === option.value}
              onClick={() => setArea(area === option.value ? "" : option.value)}
              className={cx(
                "min-h-11 rounded-lg border px-3 text-sm font-bold transition-colors",
                area === option.value ? "border-transparent bg-grape text-white" : "border-ink bg-white hover:bg-lavender",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field name="budget" label="Budget (optional)" placeholder="For example: around £500, or open to quotes" />
        <SubmitButton pendingLabel="Posting…">Post to the board</SubmitButton>
      </div>
    </ActionForm>
  );
}
