import type { NotificationView } from "@afterclass/api-client";
import { Stack, router } from "expo-router";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Button, EmptyState, ErrorState, ListItem, LoadingState } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { toNativeRoute } from "@/lib/links";
import { useAction, useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

const ICONS: Record<string, "bell" | "file-text" | "send" | "calendar" | "credit-card" | "message-circle" | "users" | "shield"> = {
  requests: "file-text",
  proposals: "send",
  bookings: "calendar",
  payments: "credit-card",
  messages: "message-circle",
  community: "users",
  account: "shield",
};

/** In-app notification centre. Notification text is deliberately generic; the detail is behind the link. */
export default function Notifications() {
  const { refresh } = useAuth();
  const query = useQuery(() => api.notifications.list({ limit: 60 }), []);
  const action = useAction();

  const open = async (item: NotificationView) => {
    if (!item.read_at) {
      await api.notifications.markRead(item.id).catch(() => undefined);
      void query.reload();
      void refresh();
    }
    const route = toNativeRoute(item.link);
    if (route) router.push(route);
  };

  return (
    <>
      <Stack.Screen options={{ title: "Notifications" }} />
      {query.data === undefined ? (
        query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refresh()} />
        ) : (
          <LoadingState />
        )
      ) : (
        <FlatList<NotificationView>
          data={query.data.items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
          ListHeaderComponent={
            query.data.unread > 0 ? (
              <Button
                label={`Mark all ${query.data.unread} as read`}
                variant="secondary"
                compact
                loading={action.busy}
                onPress={() =>
                  void action
                    .run(() => api.notifications.markAllRead(), { alertOnError: true })
                    .then(() => {
                      void query.reload();
                      void refresh();
                    })
                }
              />
            ) : undefined
          }
          ListEmptyComponent={<EmptyState doodle="bubble" title="Nothing new" body="Updates about your requests, bookings, messages and community replies will appear here." />}
          renderItem={({ item }) => (
            <ListItem
              icon={ICONS[item.category] ?? "bell"}
              title={item.title}
              subtitle={item.body}
              meta={ago(item.created_at).toUpperCase()}
              right={item.read_at ? undefined : <View style={styles.dot} accessibilityLabel="Unread" />}
              onPress={() => void open(item)}
            />
          )}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.grape },
});
