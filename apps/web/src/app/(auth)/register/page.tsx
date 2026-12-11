import type { Metadata } from "next";
import Link from "next/link";
import { MINIMUM_AGE } from "@afterclass/core";
import { ActionForm, Checkbox, Field, SubmitButton } from "@/components/ui/form";
import { param } from "@/lib/format";
import { registerAction } from "../actions";
import { RoleChoice } from "./role-choice";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Join AfterClass free. Find your people, learn from verified experts, or share your expertise.",
};

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const query = await searchParams;
  const as = param(query.as);
  const intent = as === "talent" || as === "expert" ? "talent" : as === "partner" ? "partner" : "student";

  return (
    <>
      <h1 className="text-[2rem] font-bold">Join AfterClass</h1>
      <p className="mt-2 text-muted-ink">Free to join. The community is yours whether or not you ever book a session.</p>

      <ActionForm action={registerAction} className="mt-7 space-y-5">
        {/* Campaign details are only stored if you tick the analytics box below. */}
        <input type="hidden" name="utm_source" value={param(query.utm_source) ?? ""} />
        <input type="hidden" name="utm_medium" value={param(query.utm_medium) ?? ""} />
        <input type="hidden" name="utm_campaign" value={param(query.utm_campaign) ?? ""} />

        <RoleChoice defaultValue={intent} />

        <Field name="displayName" label="Your name" autoComplete="name" required hint="Shown on your profile and in the community." />
        <Field name="email" label="Email address" type="email" autoComplete="email" inputMode="email" required />
        <Field name="password" label="Password" type="password" autoComplete="new-password" required hint="At least 12 characters. A few unrelated words works well." />
        <Field
          name="dateOfBirth"
          label="Date of birth"
          type="date"
          autoComplete="bday"
          required
          hint={`AfterClass is for adults aged ${MINIMUM_AGE} and over. We check your age and do not keep your date of birth.`}
        />

        <div className="space-y-3.5 rounded-lg bg-grape-wash p-4">
          <Checkbox
            name="acceptPolicies"
            label={
              <>
                I agree to the{" "}
                <Link href="/terms" className="link" target="_blank">
                  Terms
                </Link>
                ,{" "}
                <Link href="/privacy" className="link" target="_blank">
                  Privacy Policy
                </Link>
                ,{" "}
                <Link href="/academic-integrity" className="link" target="_blank">
                  Academic Integrity Policy
                </Link>{" "}
                and{" "}
                <Link href="/community-guidelines" className="link" target="_blank">
                  Community Guidelines
                </Link>
                .
              </>
            }
          />
          <Checkbox name="marketingConsent" label="Send me occasional AfterClass news and tips." hint="Optional. You will still get the essential messages about your account and bookings." />
          <Checkbox name="analyticsConsent" label="Help improve AfterClass by sharing how I found it." hint="Optional. Lets us record the campaign that brought you here, nothing more." />
        </div>

        <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>
      </ActionForm>

      <p className="mt-8 border-t border-line pt-6 text-muted-ink">
        Already have an account?{" "}
        <Link href="/login" className="link">
          Sign in
        </Link>
      </p>
    </>
  );
}
