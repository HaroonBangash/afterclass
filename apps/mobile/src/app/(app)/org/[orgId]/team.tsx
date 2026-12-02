import { ORG_ROLE_LABEL, type OrgRole } from "@afterclass/core";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Chips, ErrorBanner, Input, QueryBoundary, Row, Screen, SectionTitle, Sheet, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { ago, labelise } from "@/lib/format";
import { confirm, useAction, useQuery } from "@/lib/query";

type InviteRole = Exclude<OrgRole, "owner">;
const ROLES: readonly { value: InviteRole; label: string }[] = [
  { value: "coordinator", label: "Coordinator" },
  { value: "billing", label: "Billing" },
  { value: "viewer", label: "Viewer" },
];
const ROLE_NOTE: Record<InviteRole, string> = {
  coordinator: "Creates requests, compares proposals and coordinates sessions. Cannot manage the team or billing settings.",
  billing: "Sees invoices and can pay. Cannot see learner references, requests or messages.",
  viewer: "Read-only view of requests and bookings. Cannot change anything.",
};

/** PAR-02: the owner invites and revokes staff. The server refuses this screen's data to everyone else. */
export default function Team() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  const me = useMe();
  const query = useQuery(() => api.organisations.team(orgId), [orgId]);
  const action = useAction();
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("coordinator");
  const [editing, setEditing] = useState<{ accountId: string; name: string; role: OrgRole } | null>(null);

  const invite = async () => {
    const ok = await action.run(() => api.organisations.invite(orgId, { email: email.trim(), role }));
    if (ok) {
      setInviting(false);
      setEmail("");
      await query.reload();
      Alert.alert("Invitation sent", "They will receive an email with a single-use link that expires in 7 days.");
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Team" }} />
      <QueryBoundary query={query}>
        {({ members, invitations }) => (
          <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
            <Txt muted>Give each person the least access they need. Removing someone ends their access immediately.</Txt>
            <Button label="Invite a team member" icon="user-plus" onPress={() => setInviting(true)} />

            <SectionTitle title="Members" />
            {members.map((member) => {
              const isMe = member.account_id === me.session.accountId;
              const active = member.status === "active";
              return (
                <Card key={member.account_id}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Txt variant="bodyStrong" style={{ flex: 1 }}>
                      {member.display_name}
                      {isMe ? " (you)" : ""}
                    </Txt>
                    <StatusPill label={active ? ORG_ROLE_LABEL[member.role] : "Removed"} tone={active ? (member.role === "owner" ? "positive" : "neutral") : "danger"} />
                  </Row>
                  <Txt variant="small" muted>
                    {member.email} · joined {ago(member.created_at)}
                  </Txt>
                  {active && !isMe && member.role !== "owner" ? (
                    <Row gap={2} wrap>
                      <Button label="Change role" variant="secondary" compact onPress={() => setEditing({ accountId: member.account_id, name: member.display_name, role: member.role })} />
                      <Button
                        label="Remove"
                        variant="danger"
                        compact
                        onPress={() =>
                          confirm(`Remove ${member.display_name}?`, "They lose access to this organisation's requests, bookings and messages straight away.", "Remove", () => {
                            void action.run(() => api.organisations.revokeMember(orgId, member.account_id), { alertOnError: true }).then(() => query.reload());
                          }, true)
                        }
                      />
                    </Row>
                  ) : null}
                </Card>
              );
            })}

            <SectionTitle title="Invitations" />
            {invitations.length === 0 ? (
              <Txt variant="small" muted>
                No invitations sent yet.
              </Txt>
            ) : (
              invitations.map((invitation) => (
                <Card key={invitation.id}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Txt variant="bodyStrong" style={{ flex: 1 }}>
                      {invitation.email}
                    </Txt>
                    <StatusPill label={labelise(invitation.state)} tone={invitation.state === "pending" ? "info" : invitation.state === "accepted" ? "positive" : "neutral"} />
                  </Row>
                  <Txt variant="small" muted>
                    {labelise(invitation.role)} · sent {ago(invitation.created_at)}
                  </Txt>
                  {invitation.state === "pending" ? (
                    <Button label="Revoke invitation" variant="ghost" compact onPress={() => void action.run(() => api.organisations.revokeInvitation(orgId, invitation.id), { alertOnError: true }).then(() => query.reload())} />
                  ) : null}
                </Card>
              ))
            )}

            <Sheet visible={inviting} onClose={() => setInviting(false)} title="Invite a team member">
              <ErrorBanner error={action.error} />
              <Input label="Their email address" hint="They must sign in with this exact address to accept." value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" error={action.fields.email} />
              <Chips label="Role" options={ROLES} value={role} onChange={(v) => setRole(v ?? "coordinator")} hint={ROLE_NOTE[role]} />
              <Button label="Send invitation" loading={action.busy} disabled={!email.includes("@")} onPress={() => void invite()} />
            </Sheet>

            <Sheet visible={editing !== null} onClose={() => setEditing(null)} title={editing ? `Role for ${editing.name}` : ""}>
              <ErrorBanner error={action.error} />
              {editing ? (
                <>
                  <Chips
                    label="Role"
                    options={ROLES}
                    value={editing.role === "owner" ? null : editing.role}
                    onChange={(v) => v && setEditing({ ...editing, role: v })}
                    hint={editing.role !== "owner" ? ROLE_NOTE[editing.role] : undefined}
                  />
                  <Button
                    label="Save role"
                    loading={action.busy}
                    onPress={() =>
                      void action.run(() => api.organisations.changeMemberRole(orgId, editing.accountId, editing.role)).then((ok) => {
                        if (ok) {
                          setEditing(null);
                          void query.reload();
                        }
                      })
                    }
                  />
                </>
              ) : null}
            </Sheet>
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}
