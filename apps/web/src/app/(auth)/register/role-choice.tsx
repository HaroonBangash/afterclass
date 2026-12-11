"use client";

import { useFormState } from "@/components/ui/form";

const ROLES = [
  { value: "student", title: "I'm a client: I want to hire", detail: "Post what you need, get messages from verified experts, book and pay safely.", tone: "bg-lime" },
  { value: "talent", title: "I'm an expert: I want to work", detail: "Offer your services. You apply with evidence and our team verifies you.", tone: "bg-lavender" },
  { value: "partner", title: "I'm hiring for an organisation", detail: "A client account with a team workspace for a business or education provider.", tone: "bg-blue" },
] as const;

/** Three plain radio buttons, presented as choice cards. Client and expert accounts are separate (D-044). */
export function RoleChoice({ defaultValue }: { defaultValue: string }) {
  const state = useFormState();
  const selected = state.values?.roleIntent ?? defaultValue;
  return (
    <fieldset>
      <legend className="field-label">Which account do you need?</legend>
      <div className="grid gap-2.5">
        {ROLES.map((role) => (
          <label
            key={role.value}
            className="flex cursor-pointer items-start gap-3 rounded-md border-[1.5px] border-line-strong bg-white p-3.5 has-[:checked]:border-ink has-[:checked]:bg-grape-wash has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-grape-deep"
          >
            <input type="radio" name="roleIntent" value={role.value} defaultChecked={selected === role.value} className="check mt-0.5 outline-none" />
            <span>
              <span className="flex items-center gap-2 font-bold">
                <span aria-hidden className={`inline-block h-3 w-3 rounded-sm border border-ink ${role.tone}`} />
                {role.title}
              </span>
              <span className="mt-0.5 block text-sm text-muted-ink">{role.detail}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="field-hint">Client and expert accounts are separate, like on most freelance platforms. To do both, use two email addresses.</p>
    </fieldset>
  );
}
