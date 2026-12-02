import type { TalentCard as TalentCardData } from "@afterclass/api-client";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { TalentCard } from "@/components/cards";
import { Button, EmptyState, ErrorState, Input, LoadingState, Segmented, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { confirm, useAction, useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

type Item = TalentCardData & { note?: string | null };

/** The organisation's preferred specialist network, and the wider directory to add from (PAR-07). */
export default function PartnerTalent() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  const [view, setView] = useState<"preferred" | "directory">("preferred");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const action = useAction();
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useQuery<Item[]>(
    async () => (view === "preferred" ? api.organisations.preferredTalent(orgId) : (await api.catalog.searchTalent({ q: debounced || undefined, limit: 50 })).items),
    [orgId, view, view === "directory" ? debounced : ""],
  );

  return (
    <FlatList<Item>
      data={query.data ?? []}
      keyExtractor={(item) => item.account_id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Segmented
            options={[
              { value: "preferred", label: "Preferred network" },
              { value: "directory", label: "All experts" },
            ]}
            value={view}
            onChange={setView}
          />
          {view === "directory" ? (
            <Input label="Search experts" value={search} onChangeText={setSearch} autoCapitalize="none" returnKeyType="search" />
          ) : (
            <Txt variant="small" muted>
              Specialists your team likes working with. Open one to send a direct request, which is still reviewed before it reaches them.
            </Txt>
          )}
        </View>
      }
      ListEmptyComponent={
        query.data === undefined ? (
          query.error ? (
            <ErrorState error={query.error} onRetry={() => void query.refresh()} />
          ) : (
            <LoadingState />
          )
        ) : view === "preferred" ? (
          <EmptyState doodle="spark" title="No preferred specialists yet" body="Add specialists from their profile after a good session, to make repeat bookings easier." action={{ label: "Browse all experts", onPress: () => setView("directory") }} />
        ) : (
          <EmptyState doodle="spark" title="No experts match that search" />
        )
      }
      renderItem={({ item }) => (
        <View style={styles.item}>
          <TalentCard talent={item} note={item.note} />
          {view === "preferred" ? (
            <View style={styles.actions}>
              <Button label="Request again" compact variant="secondary" onPress={() => router.push({ pathname: "/requests/new", params: { orgId, talentId: item.account_id, talentName: item.display_name } })} />
              <Button
                label="Remove"
                compact
                variant="ghost"
                onPress={() =>
                  confirm(`Remove ${item.display_name}?`, "They will no longer appear in your preferred network.", "Remove", () => {
                    void action.run(() => api.organisations.removePreferredTalent(orgId, item.account_id), { alertOnError: true }).then(() => query.reload());
                  })
                }
              />
            </View>
          ) : null}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 },
  header: { gap: space[3], marginBottom: space[1] },
  item: { gap: space[2] },
  actions: { flexDirection: "row", gap: space[2] },
});
