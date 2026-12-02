import { isApiError, type ApiError, type ConversationView, type MessageView } from "@afterclass/api-client";
import * as DocumentPicker from "expo-document-picker";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useReport } from "@/components/shared";
import { Banner, ErrorState, Icon, LoadingState, Row, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { toApiError } from "@/lib/query";
import { colors, fonts, layout, radius, space } from "@/theme";

const POLL_MS = 5000;
const ATTACHABLE = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

interface PendingFile {
  id: string;
  name: string;
}

/** A private thread between a buyer and a specialist, refreshed every few seconds while it is on screen. */
export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [conversation, setConversation] = useState<ConversationView | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState<PendingFile[]>([]);
  const newest = useRef<string | undefined>(undefined);
  const report = useReport();

  const merge = useCallback((incoming: MessageView[]) => {
    if (incoming.length === 0) return;
    setMessages((current) => {
      const known = new Set(current.map((m) => m.id));
      const merged = [...current, ...incoming.filter((m) => !known.has(m.id))];
      newest.current = merged[merged.length - 1]?.created_at;
      return merged;
    });
  }, []);

  const loadAll = useCallback(
    () =>
      api.messaging.conversation(id).then(
        (view) => {
          setConversation(view);
          setMessages(view.messages);
          newest.current = view.messages[view.messages.length - 1]?.created_at;
          setError(null);
        },
        (cause: unknown) => setError(toApiError(cause)),
      ),
    [id],
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Poll for newer messages only while this screen is focused, using the `after` cursor.
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        if (!newest.current && !conversation) return;
        api.messaging
          .conversation(id, newest.current)
          .then((view) => merge(view.messages))
          .catch((cause) => {
            // Losing access (for example a revoked organisation membership) closes the thread.
            if (isApiError(cause) && (cause.code === "NOT_FOUND" || cause.code === "FORBIDDEN")) setError(cause);
          });
      }, POLL_MS);
      return () => clearInterval(timer);
    }, [id, merge, conversation]),
  );

  const attach = async () => {
    if (pending.length >= 5) {
      Alert.alert("Attachment limit", "You can attach up to five files to a message.");
      return;
    }
    const picked = await DocumentPicker.getDocumentAsync({ type: ATTACHABLE, copyToCacheDirectory: true, multiple: false });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    setUploading(true);
    try {
      const stored = await api.files.upload({ uri: asset.uri, name: asset.name, type: asset.mimeType ?? "application/octet-stream" }, "message_attachment");
      if (stored.scanState !== "clean") {
        Alert.alert("File not accepted", stored.reason ?? "This file did not pass our safety checks.");
      } else {
        setPending((current) => [...current, { id: stored.id, name: stored.name }]);
      }
    } catch (cause) {
      Alert.alert("Upload failed", toApiError(cause).message);
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await api.messaging.send(id, { body, attachmentIds: pending.map((file) => file.id) });
      setDraft("");
      setPending([]);
      const view = await api.messaging.conversation(id, newest.current);
      merge(view.messages);
    } catch (cause) {
      Alert.alert("Message not sent", toApiError(cause).message);
    } finally {
      setSending(false);
    }
  };

  if (error && !conversation) {
    return (
      <>
        <Stack.Screen options={{ title: "Conversation" }} />
        <ErrorState error={error} onRetry={() => void loadAll()} />
      </>
    );
  }
  if (!conversation) {
    return (
      <>
        <Stack.Screen options={{ title: "Conversation" }} />
        <LoadingState label="Loading messages…" />
      </>
    );
  }

  return (
    <SafeAreaView style={styles.flex} edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ title: conversation.counterpart }} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}>
        <FlatList<MessageView>
          data={[...messages].reverse()}
          inverted
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListFooterComponent={
            <View style={styles.threadHeader}>
              <Txt variant="caption" center>
                {conversation.subject.toUpperCase()}
              </Txt>
              {conversation.booking_id ? (
                <Txt variant="smallStrong" color={colors.grapeDeep} center onPress={() => router.push(`/bookings/${conversation.booking_id}`)} accessibilityRole="link">
                  View booking
                </Txt>
              ) : null}
              <Txt variant="small" muted center>
                Keep arrangements and payment on AfterClass so you stay protected. Specialists teach and coach; they cannot complete assessed work.
              </Txt>
            </View>
          }
          ListEmptyComponent={
            <Txt variant="small" muted center style={styles.empty}>
              No messages yet. Say hello and agree what you would like to cover.
            </Txt>
          }
          renderItem={({ item }) => (
            <Pressable
              onLongPress={item.mine ? undefined : () => report.open("message", item.id)}
              accessibilityLabel={`${item.sender_name}: ${item.body}`}
              accessibilityHint={item.mine ? undefined : "Press and hold to report this message"}
              style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}
            >
              {!item.mine ? <Txt variant="caption">{item.sender_name.toUpperCase()}</Txt> : null}
              <Txt color={item.mine ? colors.white : colors.ink} selectable>
                {item.body}
              </Txt>
              {item.attachments.map((file) => (
                <Row key={file.id} gap={1}>
                  <Icon name="paperclip" size={14} color={item.mine ? colors.white : colors.ink} />
                  <Txt variant="small" color={item.mine ? colors.white : colors.ink} style={styles.shrink}>
                    {file.name} — open on the web to download
                  </Txt>
                </Row>
              ))}
              <Txt variant="caption" color={item.mine ? colors.lavender : colors.mutedInk}>
                {ago(item.created_at).toUpperCase()}
              </Txt>
            </Pressable>
          )}
        />
        {error ? <Banner tone="danger" title="This conversation is no longer available to you" /> : null}
        {conversation.can_send && !error ? (
          <View style={styles.composer}>
            {pending.length > 0 ? (
              <Row gap={2} wrap>
                {pending.map((file) => (
                  <Pressable key={file.id} onPress={() => setPending((current) => current.filter((f) => f.id !== file.id))} accessibilityRole="button" accessibilityLabel={`Remove attachment ${file.name}`} style={styles.attachment}>
                    <Icon name="paperclip" size={14} />
                    <Txt variant="small" numberOfLines={1} style={styles.shrink}>
                      {file.name}
                    </Txt>
                    <Icon name="x" size={14} />
                  </Pressable>
                ))}
              </Row>
            ) : null}
            <Row gap={2} style={styles.composerRow}>
              <Pressable onPress={() => void attach()} disabled={uploading} accessibilityRole="button" accessibilityLabel="Attach a file" style={styles.iconButton}>
                <Icon name={uploading ? "loader" : "paperclip"} size={22} />
              </Pressable>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Write a message"
                placeholderTextColor={colors.lineStrong}
                accessibilityLabel="Message"
                multiline
                maxLength={4000}
                style={styles.input}
              />
              <Pressable onPress={() => void send()} disabled={!draft.trim() || sending} accessibilityRole="button" accessibilityLabel="Send message" style={[styles.iconButton, styles.send, (!draft.trim() || sending) && styles.disabled]}>
                <Icon name="send" size={20} color={colors.white} />
              </Pressable>
            </Row>
          </View>
        ) : !error ? (
          <Banner tone="neutral" title="This conversation is closed">
            The request is no longer active, so new messages cannot be sent.
          </Banner>
        ) : null}
      </KeyboardAvoidingView>
      {report.element}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.canvas },
  shrink: { flexShrink: 1 },
  list: { padding: space[4], gap: space[2] },
  threadHeader: { gap: space[1], paddingVertical: space[4], paddingHorizontal: space[4] },
  empty: { paddingVertical: space[6] },
  bubble: { maxWidth: "84%", padding: space[3], borderRadius: radius.lg, gap: 4 },
  mine: { alignSelf: "flex-end", backgroundColor: colors.grape, borderBottomRightRadius: 4 },
  theirs: { alignSelf: "flex-start", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: 4 },
  composer: { borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.white, padding: space[2], gap: space[2] },
  composerRow: { alignItems: "flex-end" },
  input: { flex: 1, minHeight: layout.touchTarget, maxHeight: 120, borderWidth: 1.5, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: space[3], paddingVertical: space[2], fontFamily: fonts.body, fontSize: 16, color: colors.ink, backgroundColor: colors.canvas },
  iconButton: { width: layout.touchTarget, height: layout.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  send: { backgroundColor: colors.grape },
  disabled: { opacity: 0.5 },
  attachment: { flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%", minHeight: 36, paddingHorizontal: space[2], borderRadius: radius.sm, backgroundColor: colors.lavender },
});
