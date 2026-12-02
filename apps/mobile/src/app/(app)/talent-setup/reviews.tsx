import { Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Card, EmptyState, Icon, QueryBoundary, Row, Screen, SectionTitle, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, money } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

const pct = (value: number | null) => (value === null ? "—" : `${value}%`);

/** Reviews and performance: reliability and satisfaction, never learners' grades or volume of work. */
export default function ReviewsAndPerformance() {
  const query = useQuery(async () => ({ performance: await api.talent.performance(), reviews: await api.talent.reviews("buyer_to_talent") }), []);
  return (
    <>
      <Stack.Screen options={{ title: "Reviews and performance" }} />
      <QueryBoundary query={query}>
        {({ performance, reviews }) => {
          const max = Math.max(1, ...performance.ratingBreakdown.map((r) => r.count));
          return (
            <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
              <View style={styles.grid}>
                <Stat label="Average rating" value={performance.ratingAvg === null ? "—" : performance.ratingAvg.toFixed(1)} note={`${performance.ratingCount} review${performance.ratingCount === 1 ? "" : "s"}`} />
                <Stat label="Completion rate" value={pct(performance.completionRate)} note={`${performance.bookingsCompleted} completed`} />
                <Stat label="Proposals selected" value={pct(performance.winRate)} note={`${performance.proposalsSelected} of ${performance.proposalsSent}`} />
                <Stat label="Disputes upheld" value={String(performance.disputesUpheld)} note={`${performance.bookingsCancelled} cancelled after payment`} />
              </View>

              <SectionTitle title="Rating breakdown" />
              <Card>
                {performance.ratingBreakdown.map((row) => (
                  <Row key={row.rating} gap={2} accessibilityLabel={`${row.rating} stars: ${row.count}`}>
                    <Txt variant="small" style={styles.star}>
                      {row.rating} ★
                    </Txt>
                    <View style={styles.track}>
                      <View style={[styles.bar, { width: `${(row.count / max) * 100}%` }]} />
                    </View>
                    <Txt variant="small" style={styles.count}>
                      {row.count}
                    </Txt>
                  </Row>
                ))}
              </Card>

              <SectionTitle title="Earnings by month" />
              {performance.earningsByMonth.length === 0 ? (
                <Txt variant="small" muted>
                  No payouts yet.
                </Txt>
              ) : (
                <Card>
                  {performance.earningsByMonth.map((month) => (
                    <Row key={month.month} style={{ justifyContent: "space-between" }}>
                      <Txt>{month.month}</Txt>
                      <Txt variant="bodyStrong">
                        {money(month.net_minor)} · {month.bookings} booking{month.bookings === 1 ? "" : "s"}
                      </Txt>
                    </Row>
                  ))}
                </Card>
              )}

              <SectionTitle title="What buyers said" />
              {reviews.length === 0 ? (
                <EmptyState doodle="spark" title="No reviews yet" body="Reviews come only from buyers who completed a paid session with you. They cannot be bought or invited from anyone else." />
              ) : (
                reviews.map((review) => (
                  <Card key={review.id}>
                    <Row gap={1}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Icon key={star} name="star" size={14} color={star <= review.rating ? colors.grape : colors.line} />
                      ))}
                    </Row>
                    <Txt variant="bodyStrong" numberOfLines={2}>
                      {review.booking_title}
                    </Txt>
                    {review.body ? <Txt variant="small">{review.body}</Txt> : null}
                    <Txt variant="caption">
                      {review.author_label.toUpperCase()} · {ago(review.created_at).toUpperCase()}
                    </Txt>
                  </Card>
                ))
              )}
            </Screen>
          );
        }}
      </QueryBoundary>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card style={styles.stat}>
      <Txt variant="title">{value}</Txt>
      <Txt variant="smallStrong">{label}</Txt>
      <Txt variant="small" muted>
        {note}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  stat: { flexBasis: "47%", flexGrow: 1 },
  star: { width: 36 },
  count: { width: 28, textAlign: "right" },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.lavender, overflow: "hidden" },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.grape },
});
