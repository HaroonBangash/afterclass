import { STUDY_LEVELS } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useReport } from "@/components/shared";
import { Avatar, Button, Card, QueryBoundary, Row, Screen, SectionTitle, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { confirm, useAction, useQuery } from "@/lib/query";

/** A member's community card: deliberately minimal, with block and report. */
export default function Member() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const query = useQuery(() => api.community.member(id), [id]);
  const action = useAction();
  const report = useReport();
  const isMe = me.session.accountId === id;

  return (
    <>
      <Stack.Screen options={{ title: "Member" }} />
      <QueryBoundary query={query}>
        {(member) => (
          <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
            <Card>
              <Row gap={3}>
                <Avatar name={member.display_name} hue={member.avatar_hue} size={64} />
                <Txt variant="title" style={{ flex: 1 }} accessibilityRole="header">
                  {member.display_name}
                </Txt>
              </Row>
              <Row gap={2} wrap>
                {member.is_talent ? <StatusPill label="Verified specialist" tone="positive" /> : null}
                {member.study_level ? <StatusPill label={STUDY_LEVELS.find((l) => l.value === member.study_level)?.label ?? member.study_level} tone="neutral" /> : null}
              </Row>
              {member.bio ? <Txt>{member.bio}</Txt> : <Txt muted>No bio yet.</Txt>}
              {member.is_talent ? <Button label="View expert profile" variant="secondary" compact onPress={() => router.push(`/expert/${member.id}`)} /> : null}
            </Card>
            {member.groups.length > 0 ? (
              <>
                <SectionTitle title="Communities" />
                <Row gap={2} wrap>
                  {member.groups.map((group) => (
                    <StatusPill key={group.slug} label={group.name} tone="neutral" />
                  ))}
                </Row>
              </>
            ) : null}
            {!isMe ? (
              <>
                {member.blocked_by_me ? (
                  <Button label="Unblock" variant="secondary" loading={action.busy} onPress={() => void action.run(() => api.community.unblock(id), { alertOnError: true }).then(() => query.reload())} />
                ) : (
                  <Button
                    label="Block this person"
                    variant="danger"
                    onPress={() =>
                      confirm(`Block ${member.display_name}?`, "You will no longer see each other's posts or replies, and they will not be able to message you.", "Block", () => {
                        void action.run(() => api.community.block(id), { alertOnError: true }).then((ok) => ok && router.back());
                      }, true)
                    }
                  />
                )}
                <Button label="Report this profile" variant="ghost" icon="flag" onPress={() => report.open("profile", id)} />
              </>
            ) : null}
            {report.element}
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}
