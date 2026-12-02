import { Stack, router } from "expo-router";
import { GroupCard } from "@/components/cards";
import { Button, QueryBoundary, Screen, SectionTitle, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";

export default function Groups() {
  const query = useQuery(async () => ({ open: await api.community.groups(), study: await api.community.groups({ kind: "study_group", mine: true }) }), []);
  return (
    <>
      <Stack.Screen options={{ title: "Communities" }} />
      <QueryBoundary query={query}>
        {({ open, study }) => (
          <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
            <Txt muted>Free to join, moderated, and never a sales pitch. Join the ones that fit what you are studying.</Txt>
            {open.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
            <SectionTitle title="Your study groups" action={{ label: "Find or start one", onPress: () => router.push("/community/study-groups") }} />
            {study.length === 0 ? (
              <Txt variant="small" muted>
                You are not in a study group yet.
              </Txt>
            ) : (
              study.map((group) => <GroupCard key={group.id} group={group} />)
            )}
            <Button label="Study groups" variant="secondary" icon="users" onPress={() => router.push("/community/study-groups")} />
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}
