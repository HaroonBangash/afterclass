"use client";

import { useFormState } from "@/components/ui/form";

const ROLES = [
  { value: "student", title: "I want to learn", detail: "Join the community, find experts and post learning requests.", tone: "bg-lime" },
  { value: "talent", title: "I want to teach", detail: "Apply to become a verified specialist. You can still learn too.", tone: "bg-lavender" },
  { value: "partner", title: "I represent a business", detail: "Arrange specialist support for your organisation's learners.", tone: "bg-blue" },
] as const;

/** Three plain radio buttons, presented as choice cards. One account can add other roles later. */
export function RoleChoice({ defaultValue }: { defaultValue: string }) {
  const state = useFormState();
  const selected = state.values?.roleIntent ?? defaultValue;
  return (
    <fieldset>
      <legend className="field-label">What brings you here?</legend>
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
      <p className="field-hint">One account covers everything. You can add another role later.</p>
    </fieldset>
  );
}
