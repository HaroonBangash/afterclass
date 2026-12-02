import { Stack } from "expo-router";
import { Button, EmptyState, ListItem, QueryBoundary, Screen, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";

export default function Blocked() {
  const query = useQuery(() => api.community.blocked(), []);
  const action = useAction();
  return (
    <>
      <Stack.Screen options={{ title: "Blocked people" }} />
      <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
        <Txt muted>People you block cannot message you, and neither of you sees the other&apos;s posts or replies.</Txt>
        <QueryBoundary query={query} isEmpty={(list) => list.length === 0} empty={<EmptyState title="Nobody is blocked" body="You can block someone from their profile or a post." />}>
          {(list) => (
            <>
              {list.map((person) => (
                <ListItem
                  key={person.account_id}
                  title={person.display_name}
                  subtitle={`Blocked ${ago(person.created_at)}`}
                  right={<Button label="Unblock" variant="secondary" compact loading={action.busy} onPress={() => void action.run(() => api.community.unblock(person.account_id), { alertOnError: true }).then(() => query.reload())} />}
                />
              ))}
            </>
          )}
        </QueryBoundary>
      </Screen>
    </>
  );
}
