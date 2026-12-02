import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Banner, Button, Card, ErrorBanner, QueryBoundary, Row, Screen, StatusPill, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { labelise, when } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";

export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery(() => api.support.ticket(id), [id], { pollMs: 30_000 });
  const action = useAction();
  const [reply, setReply] = useState("");

  const send = async () => {
    const ok = await action.run(() => api.support.reply(id, reply.trim()));
    if (ok) {
      setReply("");
      await query.reload();
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Support request" }} />
      <QueryBoundary query={query}>
        {(ticket) => (
          <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
            <Card>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt variant="caption">
                  {ticket.reference} · {labelise(ticket.category).toUpperCase()}
                </Txt>
                <StatusPill label={ticket.status === "waiting_on_member" ? "Waiting for you" : labelise(ticket.status)} tone={ticket.status === "waiting_on_member" ? "warning" : ticket.status === "open" ? "info" : "neutral"} />
              </Row>
              <Txt variant="heading" accessibilityRole="header">
                {ticket.subject}
              </Txt>
            </Card>
            {ticket.messages.map((message) => (
              <Card key={message.id} accent={message.from_staff ? "wash" : undefined}>
                <Txt variant="caption">
                  {message.author_name.toUpperCase()} · {when(message.created_at).toUpperCase()}
                </Txt>
                <Txt selectable>{message.body}</Txt>
              </Card>
            ))}
            {ticket.status === "closed" ? (
              <Banner tone="neutral" title="This request is closed">
                Open a new one if you still need help.
              </Banner>
            ) : (
              <>
                <ErrorBanner error={action.error} />
                <TextArea label="Reply" value={reply} onChangeText={setReply} maxLength={4000} error={action.fields.body} />
                <Button label="Send reply" loading={action.busy} disabled={!reply.trim()} onPress={() => void send()} />
              </>
            )}
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}
