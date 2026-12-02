import { ORG_ROLE_LABEL, ORG_TYPES, orgCan } from "@afterclass/core";
import { router, useLocalSearchParams } from "expo-router";
import { Card, KeyValue, ListItem, QueryBoundary, Screen, SectionTitle, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";

/** Organisation account: what each role may open is decided by the server; the menu only mirrors it. */
export default function PartnerAccount() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  const query = useQuery(() => api.organisations.get(orgId), [orgId]);
  return (
    <QueryBoundary query={query}>
      {(org) => {
        const can = (permission: Parameters<typeof orgCan>[1]) => orgCan(org.myRole, permission);
        return (
          <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
            <Card>
              <Txt variant="heading" accessibilityRole="header">
                {org.legal_name}
              </Txt>
              <KeyValue label="Type" value={ORG_TYPES.find((t) => t.value === org.org_type)?.label ?? org.org_type} />
              <KeyValue label="Country" value={org.country} />
              <KeyValue label="Your role" value={ORG_ROLE_LABEL[org.myRole]} />
            </Card>

            <SectionTitle title="Organisation" />
            {can("org.learners.view") ? <ListItem icon="user-check" title="Learner references" subtitle="Authority and permitted scope for each learner" onPress={() => router.push(`/org/${orgId}/learners`)} /> : null}
            {can("org.team") ? <ListItem icon="users" title="Team" subtitle="Invite staff and manage roles" onPress={() => router.push(`/org/${orgId}/team`)} /> : null}
            {can("org.billing.view") ? <ListItem icon="file-text" title="Invoices and payments" onPress={() => router.push({ pathname: "/payments", params: { orgId } })} /> : null}
            {can("org.messages") ? <ListItem icon="message-circle" title="Messages" subtitle="Conversations with specialists" onPress={() => router.push({ pathname: "/org-inbox", params: { orgId } })} /> : null}
            {can("org.settings") ? <ListItem icon="settings" title="Organisation settings" subtitle="Billing contact and details" onPress={() => router.push(`/org/${orgId}/settings`)} /> : null}
            <ListItem icon="life-buoy" title="Support and disputes" onPress={() => router.push({ pathname: "/support", params: { orgId } })} />

            <SectionTitle title="You" />
            <ListItem icon="users" title="Community" onPress={() => router.push("/community")} />
            <ListItem icon="user" title="My account and workspaces" onPress={() => router.push("/settings")} />
          </Screen>
        );
      }}
    </QueryBoundary>
  );
}
