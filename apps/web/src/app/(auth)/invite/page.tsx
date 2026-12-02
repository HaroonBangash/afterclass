import type { Metadata } from "next";
import { ORG_ROLE_LABEL, type OrgRole } from "@afterclass/core";
import { organisations } from "@afterclass/server";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { ButtonLink, Notice } from "@/components/ui/primitives";
import { param } from "@/lib/format";
import { getActor } from "@/lib/session";
import { acceptOrgInvitationAction } from "../actions";

export const metadata: Metadata = { title: "Organisation invitation", robots: { index: false } };

export default async function InvitePage({ searchParams }: PageProps<"/invite">) {
  const token = param((await searchParams).token);
  const invitation = token ? await organisations.previewInvitation(token) : null;
  if (!token || !invitation) {
    return (
      <>
        <h1 className="text-[2rem] font-bold">This invitation is no longer valid</h1>
        <Notice tone="warning" className="mt-5">
          It may have expired, been withdrawn or already been used. Ask the organisation&rsquo;s owner to send a new one.
        </Notice>
      </>
    );
  }
  const actor = await getActor();
  const here = `/invite?token=${encodeURIComponent(token)}`;
  return (
    <>
      <p className="eyebrow text-grape-deep">AfterClass Partners</p>
      <h1 className="mt-2 text-[2rem] font-bold">Join {invitation.orgName}</h1>
      <p className="mt-3 text-muted-ink">
        You have been invited as <strong className="text-ink">{ORG_ROLE_LABEL[invitation.role as OrgRole] ?? invitation.role}</strong>. The invitation was sent to{" "}
        <strong className="text-ink">{invitation.email}</strong> and can only be accepted by that address.
      </p>
      {!actor ? (
        <div className="mt-6 space-y-4">
          <Notice tone="info">Sign in, or create an account with that email address, then come back to accept.</Notice>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={`/login?next=${encodeURIComponent(here)}`}>Sign in</ButtonLink>
            <ButtonLink href="/register?as=partner" variant="secondary">
              Create an account
            </ButtonLink>
          </div>
        </div>
      ) : actor.email !== invitation.email ? (
        <Notice tone="warning" className="mt-6" title="You are signed in with a different address">
          Sign out and sign in as {invitation.email} to accept this invitation.
        </Notice>
      ) : (
        <ActionForm action={acceptOrgInvitationAction} className="mt-6">
          <input type="hidden" name="token" value={token} />
          <SubmitButton pendingLabel="Joining…">Accept invitation</SubmitButton>
        </ActionForm>
      )}
    </>
  );
}
