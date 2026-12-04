import type { ListingView, TalentCard as TalentCardData } from "@afterclass/api-client";
import { SUBJECT_CATEGORIES } from "@afterclass/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { TalentCard } from "@/components/cards";
import { Card, Chips, EmptyState, ErrorState, Input, LoadingState, Row, Segmented, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

type View_ = "experts" | "saved" | "services";
type Sort = "recommended" | "rate_low" | "rating" | "newest";

const CATEGORY_OPTIONS = SUBJECT_CATEGORIES.map((c) => ({ value: c.slug as string, label: c.name as string }));
const SORTS: readonly { value: Sort; label: string }[] = [
  { value: "recommended", label: "Recommended" },
  { value: "rating", label: "Top rated" },
  { value: "rate_low", label: "Lowest rate" },
  { value: "newest", label: "Newest" },
];

/** Explore verified experts and published services, with search, subject filter and sort. */
export default function Explore() {
  const params = useLocalSearchParams<{ view?: string }>();
  const requested = params.view === "saved" || params.view === "services" || params.view === "experts" ? params.view : null;
  const [view, setView] = useState<View_>(requested ?? "experts");
  const [seenRequest, setSeenRequest] = useState(requested);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("recommended");

  // Another screen can link here asking for a particular view (for example "Saved experts" on Home).
  if (requested !== seenRequest) {
    setSeenRequest(requested);
    if (requested) setView(requested);
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const experts = useQuery(
    async (): Promise<TalentCardData[]> => (view === "saved" ? api.savedTalent.list() : (await api.catalog.searchTalent({ q: debounced || undefined, category: category ?? undefined, sort, limit: 50 })).items),
    [view === "services" ? "off" : view, debounced, category, sort],
    { enabled: view !== "services" },
  );
  const services = useQuery(() => api.catalog.services({ q: debounced || undefined, category: category ?? undefined, limit: 50 }), [debounced, category], { enabled: view === "services" });

  const header = (
    <View style={styles.header}>
      <Segmented
        options={[
          { value: "experts", label: "Experts" },
          { value: "saved", label: "Saved" },
          { value: "services", label: "Services" },
        ]}
        value={view}
        onChange={setView}
      />
      {view !== "saved" ? (
        <>
          <Input label={view === "services" ? "Search services" : "Search experts"} value={search} onChangeText={setSearch} placeholder="Try “regression”, “Python” or “referencing”" autoCapitalize="none" returnKeyType="search" />
          <Chips options={CATEGORY_OPTIONS} value={category} onChange={setCategory} allowClear />
          {view === "experts" ? <Chips options={SORTS} value={sort} onChange={(value) => setSort(value ?? "recommended")} /> : null}
        </>
      ) : null}
    </View>
  );

  if (view === "services") {
    return (
      <FlatList<ListingView>
        data={services.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={services.refreshing} onRefresh={() => void services.refresh()} tintColor={colors.grape} />}
        ListEmptyComponent={
          services.data === undefined ? (
            services.error ? (
              <ErrorState error={services.error} onRetry={() => void services.refresh()} />
            ) : (
              <LoadingState />
            )
          ) : (
            <EmptyState doodle="books" title="No services match yet" body="Service listings are reviewed before they appear. You can always post a learning request and let experts come to you." action={{ label: "Post a request", onPress: () => router.push("/requests/new") }} />
          )
        }
        renderItem={({ item }) => (
          <Card onPress={() => router.push({ pathname: "/requests/new", params: { listingId: item.id, talentId: item.talent_id, subject: item.subject_slug, title: item.title } })} accessibilityLabel={`${item.title} with ${item.talent_name}`}>
            <Row style={styles.between}>
              <Txt variant="caption">{item.subject.toUpperCase()}</Txt>
              <StatusPill label={item.format === "small_group" ? "Small group" : "One to one"} tone="neutral" />
            </Row>
            <Txt variant="bodyStrong">{item.title}</Txt>
            <Txt variant="small" muted numberOfLines={3}>
              {item.description}
            </Txt>
            <Row style={styles.between}>
              <Txt variant="small" muted>
                {item.talent_name} · {item.session_minutes} min
              </Txt>
              <Txt variant="smallStrong">{money(item.price_minor, item.currency)}</Txt>
            </Row>
          </Card>
        )}
      />
    );
  }

  return (
    <FlatList<TalentCardData>
      data={experts.data ?? []}
      keyExtractor={(item) => item.account_id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={experts.refreshing} onRefresh={() => void experts.refresh()} tintColor={colors.grape} />}
      ListEmptyComponent={
        experts.data === undefined ? (
          experts.error ? (
            <ErrorState error={experts.error} onRetry={() => void experts.refresh()} />
          ) : (
            <LoadingState label="Finding verified experts…" />
          )
        ) : view === "saved" ? (
          <EmptyState doodle="spark" title="No saved experts yet" body="Save an expert from their profile to find them again quickly." />
        ) : (
          <EmptyState
            doodle="spark"
            title="No experts match that search"
            body="Try a broader subject, or post a learning request so verified specialists can come to you."
            action={{ label: "Post a learning request", onPress: () => router.push("/requests/new") }}
          />
        )
      }
      renderItem={({ item }) => <TalentCard talent={item} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 },
  header: { gap: space[3], marginBottom: space[1] },
  between: { justifyContent: "space-between", flexWrap: "wrap", rowGap: space[1], gap: space[2] },
});
