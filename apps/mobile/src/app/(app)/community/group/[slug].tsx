import type { PostView } from "@afterclass/api-client";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { PostCard } from "@/components/cards";
import { VerifyEmailBanner } from "@/components/shared";
import { Button, Card, EmptyState, ErrorState, LoadingState, Row, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { confirm, useAction, useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

export default function Group() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const group = useQuery(() => api.community.group(slug), [slug]);
  const feed = useQuery(() => api.community.feed({ group: slug, limit: 50 }), [slug]);
  const action = useAction();

  const toggle = async () => {
    if (!group.data) return;
    const joined = group.data.joined;
    await action.run(() => (joined ? api.community.leave(slug) : api.community.join(slug)), { alertOnError: true });
    await group.reload();
    await feed.reload();
  };

  if (group.data === undefined) {
    return (
      <>
        <Stack.Screen options={{ title: "Community" }} />
        {group.error ? <ErrorState error={group.error} onRetry={() => void group.refresh()} /> : <LoadingState />}
      </>
    );
  }
  const data = group.data;
  const isStudyGroup = data.kind === "study_group";

  const header = (
    <View style={styles.header}>
      <Card accent={data.accent === "lime" ? "lime" : data.accent === "peach" ? "peach" : data.accent === "blue" ? "blue" : "lavender"} outlined>
        <Txt variant="title" accessibilityRole="header">
          {data.name}
        </Txt>
        <Txt>{data.description}</Txt>
        {data.meeting_note ? <Txt variant="small">Meets: {data.meeting_note}</Txt> : null}
        <Row gap={2} wrap>
          <StatusPill label={`${data.member_count} member${data.member_count === 1 ? "" : "s"}${data.capacity ? ` of ${data.capacity}` : ""}`} tone="neutral" />
          {data.is_host ? <StatusPill label="You host this group" tone="positive" /> : data.joined ? <StatusPill label="Joined" tone="positive" /> : null}
        </Row>
      </Card>
      <VerifyEmailBanner />
      <Row gap={2} wrap>
        {data.joined ? (
          <Button label="Start a discussion" icon="edit-3" compact onPress={() => router.push({ pathname: "/community/new-post", params: { group: slug } })} />
        ) : (
          <Button label={isStudyGroup ? "Join study group" : "Join community"} compact loading={action.busy} onPress={() => void toggle()} />
        )}
        <Button label="Events" icon="calendar" variant="secondary" compact onPress={() => router.push({ pathname: "/community/events", params: { group: slug } })} />
        {data.joined && !data.is_host ? (
          <Button label="Leave" variant="ghost" compact onPress={() => confirm(`Leave ${data.name}?`, "You can join again at any time.", "Leave", () => void toggle())} />
        ) : null}
      </Row>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: data.name }} />
      <FlatList<PostView>
        data={feed.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            refreshing={feed.refreshing}
            onRefresh={() => {
              void feed.refresh();
              void group.reload();
            }}
            tintColor={colors.grape}
          />
        }
        ListEmptyComponent={
          feed.data === undefined ? (
            feed.error ? (
              <ErrorState error={feed.error} onRetry={() => void feed.refresh()} />
            ) : (
              <LoadingState />
            )
          ) : isStudyGroup && !data.joined ? (
            <EmptyState doodle="together" title="Members only" body="Discussions in a study group are visible to its members. Join to take part." />
          ) : (
            <EmptyState doodle="bubble" title="No discussions yet" body="Be the first to ask a question or share something useful." />
          )
        }
        renderItem={({ item }) => <PostCard post={item} />}
      />
    </>
  );
}

const styles = StyleSheet.create({
  list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 },
  header: { gap: space[3], marginBottom: space[1] },
});
