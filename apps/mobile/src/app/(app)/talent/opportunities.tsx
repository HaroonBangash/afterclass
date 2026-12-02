import { isApiError, type OpportunityView } from "@afterclass/api-client";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { OpportunityCard } from "@/components/cards";
import { Button, CheckRow, EmptyState, ErrorState, Input, LoadingState } from "@/components/ui";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

/** Approved, eligible requests in the specialist's verified subjects. Buyer identity is never included. */
export default function Opportunities() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [unanswered, setUnanswered] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useQuery(() => api.talent.opportunities({ q: debounced || undefined, unanswered, limit: 50 }), [debounced, unanswered]);

  if (query.error && isApiError(query.error) && query.error.code === "FORBIDDEN" && query.data === undefined) {
    return (
      <View style={styles.center}>
        <EmptyState
          doodle="spark"
          title="Opportunities open once you are verified"
          body="Only verified specialists can see learning requests and send proposals. Finish your application and our team will review it."
          action={{ label: "Go to my application", onPress: () => router.push("/talent-setup/apply") }}
        />
      </View>
    );
  }

  return (
    <FlatList<OpportunityView>
      data={query.data ?? []}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Input label="Search opportunities" value={search} onChangeText={setSearch} autoCapitalize="none" returnKeyType="search" />
          <CheckRow label="Only show requests I have not proposed on" checked={unanswered} onChange={setUnanswered} />
          <Button label="My proposals" variant="secondary" compact icon="send" onPress={() => router.push("/proposals")} />
        </View>
      }
      ListEmptyComponent={
        query.data === undefined ? (
          query.error ? (
            <ErrorState error={query.error} onRetry={() => void query.refresh()} />
          ) : (
            <LoadingState label="Looking for matching requests…" />
          )
        ) : (
          <EmptyState doodle="books" title="No matching requests right now" body="You will be notified when a new eligible request matches your verified skills. We never promise a volume of work." />
        )
      }
      renderItem={({ item }) => <OpportunityCard opportunity={item} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 },
  header: { gap: space[3], marginBottom: space[1] },
  center: { flex: 1, justifyContent: "center", backgroundColor: colors.canvas },
});
