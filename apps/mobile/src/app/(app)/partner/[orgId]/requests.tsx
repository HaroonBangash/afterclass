import type { RequestView } from "@afterclass/api-client";
import { router, useLocalSearchParams } from "expo-router";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { RequestCard } from "@/components/cards";
import { Button, EmptyState, ErrorState, LoadingState, Row } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

/** The organisation's requests. Billing members are not given access by the server and see a clear message. */
export default function PartnerRequests() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  // Without an organisation id the API would return the member's personal requests, so wait for the route.
  const query = useQuery(() => api.requests.list({ orgId, limit: 50 }), [orgId], { enabled: Boolean(orgId) });

  if (query.data === undefined) {
    return query.error ? <ErrorState error={query.error} onRetry={() => void query.refresh()} /> : <LoadingState label="Loading requests…" />;
  }
  return (
    <FlatList<RequestView>
      data={query.data}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Row gap={2} wrap>
            <Button label="Create request" icon="plus" compact onPress={() => router.push({ pathname: "/requests/new", params: { orgId } })} />
            <Button label="Learner references" icon="user-check" variant="secondary" compact onPress={() => router.push(`/org/${orgId}/learners`)} />
          </Row>
        </View>
      }
      ListEmptyComponent={
        <EmptyState
          doodle="books"
          title="No requests yet"
          body="Create a request for an authorised learner. It is reviewed in the same way as a student's request before specialists can propose."
        />
      }
      renderItem={({ item }) => <RequestCard request={item} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 },
  header: { marginBottom: space[1] },
});
