import type { RequestView } from "@afterclass/api-client";
import { Stack, router } from "expo-router";
import { FlatList, RefreshControl, StyleSheet } from "react-native";
import { RequestCard } from "@/components/cards";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

/** The student's own learning requests. Partner requests live in the partner workspace's Requests tab. */
export default function MyRequests() {
  const query = useQuery(() => api.requests.list({ limit: 50 }), []);
  return (
    <>
      <Stack.Screen options={{ title: "Learning requests" }} />
      {query.data === undefined ? (
        query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refresh()} />
        ) : (
          <LoadingState />
        )
      ) : (
        <FlatList<RequestView>
          data={query.data}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
          ListHeaderComponent={<Button label="Post a learning request" icon="plus" onPress={() => router.push("/requests/new")} />}
          ListEmptyComponent={<EmptyState doodle="books" title="No requests yet" body="Describe what you want to understand and verified specialists will send you proposals to compare." />}
          renderItem={({ item }) => <RequestCard request={item} />}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({ list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 } });
