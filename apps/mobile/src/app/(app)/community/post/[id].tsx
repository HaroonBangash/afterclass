import type { CommentView } from "@afterclass/api-client";
import { REACTION_KINDS, type ReactionKind } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { VerifyEmailBanner, useReport } from "@/components/shared";
import { Avatar, Banner, Button, Card, ErrorBanner, Icon, QueryBoundary, Row, Screen, SectionTitle, StatusPill, TextArea, Txt, type IconName } from "@/components/ui";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { confirm, useAction, useQuery } from "@/lib/query";
import { colors, layout, radius, space } from "@/theme";

const REACTIONS: Record<ReactionKind, { icon: IconName; label: string }> = {
  like: { icon: "heart", label: "Like" },
  helpful: { icon: "thumbs-up", label: "Helpful" },
  celebrate: { icon: "award", label: "Celebrate" },
};

export default function PostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery(() => api.community.post(id), [id]);
  const action = useAction();
  const report = useReport();
  const [reply, setReply] = useState("");
  const [replyTo, setReplyTo] = useState<CommentView | null>(null);

  const act = async (task: () => Promise<unknown>) => {
    await action.run(task, { alertOnError: true });
    await query.reload();
  };

  const send = async () => {
    const body = reply.trim();
    if (!body) return;
    const result = await action.run(() => api.community.comment(id, { body, parentId: replyTo?.id }));
    if (result) {
      setReply("");
      setReplyTo(null);
      await query.reload();
    }
  };

  const renderComment = (comment: CommentView, nested: boolean) => (
    <View key={comment.id} style={[styles.comment, nested && styles.nested]}>
      <Row gap={2}>
        <Avatar name={comment.author_name} hue={comment.author_hue} size={30} />
        <Pressable style={styles.flex} onPress={() => router.push(`/community/member/${comment.author_id}`)} accessibilityRole="link" accessibilityLabel={`${comment.author_name}'s profile`}>
          <Row gap={1}>
            <Txt variant="smallStrong">{comment.author_name}</Txt>
            {comment.author_is_talent ? <Icon name="check-circle" size={14} color={colors.grape} /> : null}
          </Row>
          <Txt variant="caption">{ago(comment.created_at).toUpperCase()}</Txt>
        </Pressable>
      </Row>
      <Txt selectable>{comment.body}</Txt>
      <Row gap={4} wrap>
        <ActionLink
          icon="thumbs-up"
          label={`Helpful${comment.helpful_count > 0 ? ` (${comment.helpful_count})` : ""}`}
          active={comment.my_helpful}
          disabled={comment.mine}
          onPress={() => void act(() => api.community.toggleHelpful(comment.id))}
        />
        {!nested ? <ActionLink icon="corner-down-right" label="Reply" onPress={() => setReplyTo(comment)} /> : null}
        {comment.mine ? (
          <ActionLink icon="trash-2" label="Delete" onPress={() => confirm("Delete this reply?", "This cannot be undone.", "Delete", () => void act(() => api.community.deleteComment(comment.id)), true)} />
        ) : (
          <ActionLink icon="flag" label="Report" onPress={() => report.open("comment", comment.id)} />
        )}
      </Row>
      {comment.replies.map((child) => renderComment(child, true))}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: "Discussion" }} />
      <QueryBoundary query={query}>
        {({ post, comments }) => (
          <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
            {post.status === "pending" ? (
              <Banner tone="warning" title="Held for review">
                Only you can see this post until a moderator has checked it against the Community Guidelines.
              </Banner>
            ) : post.status === "hidden" ? (
              <Banner tone="warning" title="Hidden while a moderator reviews it" />
            ) : null}
            <Card>
              <Row gap={2}>
                <Avatar name={post.author_name} hue={post.author_hue} size={40} />
                <Pressable style={styles.flex} onPress={() => router.push(`/community/member/${post.author_id}`)} accessibilityRole="link" accessibilityLabel={`${post.author_name}'s profile`}>
                  <Row gap={1}>
                    <Txt variant="bodyStrong">{post.author_name}</Txt>
                    {post.author_is_talent ? <StatusPill label="Verified specialist" tone="positive" /> : null}
                  </Row>
                  <Txt variant="caption">
                    {post.group_name.toUpperCase()} · {ago(post.created_at).toUpperCase()}
                    {post.edited_at ? " · EDITED" : ""}
                  </Txt>
                </Pressable>
              </Row>
              <Txt variant="title" accessibilityRole="header">
                {post.title}
              </Txt>
              <Txt selectable>{post.body}</Txt>
              {post.link_url ? (
                <Txt variant="smallStrong" color={colors.grapeDeep} onPress={() => void Linking.openURL(post.link_url!)} accessibilityRole="link" style={styles.link}>
                  {post.link_url}
                </Txt>
              ) : null}
              <Row gap={2} wrap>
                {REACTION_KINDS.map((kind) => {
                  const selected = post.my_reaction === kind;
                  return (
                    <Pressable
                      key={kind}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={REACTIONS[kind].label}
                      onPress={() => void act(() => api.community.react(post.id, selected ? null : kind))}
                      style={[styles.reaction, selected && styles.reactionOn]}
                    >
                      <Icon name={REACTIONS[kind].icon} size={16} color={selected ? colors.white : colors.ink} />
                      <Txt variant="smallStrong" color={selected ? colors.white : colors.ink}>
                        {REACTIONS[kind].label}
                      </Txt>
                    </Pressable>
                  );
                })}
              </Row>
              <Txt variant="small" muted>
                {post.reaction_count} reaction{post.reaction_count === 1 ? "" : "s"} · {post.comment_count} repl{post.comment_count === 1 ? "y" : "ies"}
              </Txt>
              <Row gap={4} wrap>
                <ActionLink icon="bookmark" label={post.saved ? "Saved" : "Save"} active={post.saved} onPress={() => void act(() => api.community.setSaved(post.id, !post.saved))} />
                {post.mine ? (
                  <ActionLink
                    icon="trash-2"
                    label="Delete"
                    onPress={() =>
                      confirm("Delete this post?", "Replies will no longer be visible either.", "Delete", () => {
                        void action.run(() => api.community.deletePost(post.id), { alertOnError: true }).then((ok) => ok && router.back());
                      }, true)
                    }
                  />
                ) : (
                  <ActionLink icon="flag" label="Report" onPress={() => report.open("post", post.id)} />
                )}
              </Row>
            </Card>

            <SectionTitle title={`Replies (${post.comment_count})`} />
            {comments.length === 0 ? (
              <Txt variant="small" muted>
                No replies yet. If you can help, a short answer goes a long way.
              </Txt>
            ) : (
              comments.map((comment) => renderComment(comment, false))
            )}

            <VerifyEmailBanner />
            <ErrorBanner error={action.error} />
            {replyTo ? (
              <Row gap={2}>
                <Txt variant="small" muted style={styles.flex}>
                  Replying to {replyTo.author_name}
                </Txt>
                <ActionLink icon="x" label="Cancel" onPress={() => setReplyTo(null)} />
              </Row>
            ) : null}
            <TextArea label={replyTo ? "Your reply" : "Add a reply"} hint="Be kind and specific. Do not share or ask for completed assessed work." value={reply} onChangeText={setReply} maxLength={3000} error={action.fields.body} />
            <Button label="Post reply" loading={action.busy} disabled={!reply.trim()} onPress={() => void send()} />
            {report.element}
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}

function ActionLink({ icon, label, onPress, active, disabled }: { icon: IconName; label: string; onPress: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active, disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={6} style={[styles.actionLink, disabled && styles.disabled]}>
      <Icon name={icon} size={15} color={active ? colors.grape : colors.mutedInk} />
      <Txt variant="smallStrong" color={active ? colors.grapeDeep : colors.mutedInk}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  comment: { gap: space[2], padding: space[3], backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  nested: { marginTop: space[2], marginLeft: space[2], backgroundColor: colors.grapeWash, borderColor: colors.grapeWash },
  link: { textDecorationLine: "underline" },
  reaction: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: layout.touchTarget, paddingHorizontal: space[3], borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.white },
  reactionOn: { backgroundColor: colors.grape, borderColor: colors.grape },
  actionLink: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: layout.touchTarget },
  disabled: { opacity: 0.4 },
});
