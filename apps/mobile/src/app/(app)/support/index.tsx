import { Stack, router, useLocalSearchParams } from "expo-router";
import { Button, EmptyState, ListItem, QueryBoundary, Screen, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, labelise } from "@/lib/format";
import { useQuery } from "@/lib/query";

export default function Support() {
  const { orgId } = useLocalSearchParams<{ orgId?: string }>();
  const query = useQuery(() => api.support.tickets(orgId || undefined), [orgId]);
  return (
    <>
      <Stack.Screen options={{ title: "Help and support" }} />
      <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
        <Txt muted>Tell us what you need and a member of the AfterClass team will reply here. For a problem with a specific booking, you can also raise it from the booking page.</Txt>
        <Button label="Ask for help" icon="plus" onPress={() => router.push({ pathname: "/support/new", params: orgId ? { orgId } : {} })} />
        <QueryBoundary query={query} isEmpty={(list) => list.length === 0} empty={<EmptyState doodle="bubble" title="No requests yet" body="Anything you ask us will appear here with our replies." />}>
          {(tickets) => (
            <>
              {tickets.map((ticket) => (
                <ListItem
                  key={ticket.id}
                  title={ticket.subject}
                  subtitle={`${ticket.reference} · ${labelise(ticket.category)}`}
                  meta={`UPDATED ${ago(ticket.updated_at).toUpperCase()}`}
                  right={
                    <StatusPill
                      label={ticket.status === "waiting_on_member" ? "Reply from us" : labelise(ticket.status)}
                      tone={ticket.status === "waiting_on_member" ? "warning" : ticket.status === "open" ? "info" : "neutral"}
                    />
                  }
                  onPress={() => router.push(`/support/${ticket.id}`)}
                />
              ))}
            </>
          )}
        </QueryBoundary>
      </Screen>
    </>
  );
}
