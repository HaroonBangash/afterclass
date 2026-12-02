import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Banner, Button, Card, Divider, EmptyState, MoneyRow, QueryBoundary, Row, Screen, SectionTitle, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { money, payoutStatus, when } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";
import { space } from "@/theme";

/** TAL-04: gross amount, commission, net earnings and payout status for every booking. */
export default function Earnings() {
  const query = useQuery(() => api.talent.earnings({ limit: 50 }), []);
  const action = useAction();

  return (
    <QueryBoundary query={query} loadingLabel="Loading earnings…">
      {({ items, summary }) => (
        <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
          <View style={styles.grid}>
            <Card accent="lime" outlined style={styles.stat}>
              <Txt variant="caption" color="#25213D">
                PAID OUT
              </Txt>
              <Txt variant="title">{money(summary.paidMinor)}</Txt>
            </Card>
            <Card style={styles.stat}>
              <Txt variant="caption">ON THE WAY</Txt>
              <Txt variant="title">{money(summary.upcomingMinor)}</Txt>
            </Card>
          </View>
          {summary.heldMinor > 0 ? (
            <Banner tone="warning" title={`${money(summary.heldMinor)} is on hold or needs attention`}>
              The reason is shown on each booking below.
            </Banner>
          ) : null}

          {!summary.payoutReady ? (
            <Card accent="blue" outlined>
              <Txt variant="heading">Set up payouts</Txt>
              <Txt variant="small">
                Payouts are made by a regulated payment provider, which checks your identity. During the pilot this step is simulated: no bank details are requested and no money moves.
              </Txt>
              <Button
                label="Set up payouts (simulated)"
                loading={action.busy}
                onPress={() => void action.run(() => api.talent.onboardPayouts(), { alertOnError: true }).then(() => query.reload())}
              />
            </Card>
          ) : (
            <Banner tone="positive" title="Payouts are set up">
              Simulated provider during the pilot. Earnings are released by our finance team once the buyer confirms and nothing is under review.
            </Banner>
          )}

          <SectionTitle title="By booking" />
          {items.length === 0 ? (
            <EmptyState doodle="calendar" title="No earnings yet" body="When a buyer pays for a booking with you, it appears here with its gross amount, commission and what you will receive." />
          ) : (
            items.map((item) => (
              <Card key={item.transfer_id} onPress={() => router.push(`/bookings/${item.booking_id}`)} accessibilityLabel={`Earnings for ${item.booking_title}`}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Txt variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>
                    {item.booking_title}
                  </Txt>
                  <StatusPill {...payoutStatus(item.state)} />
                </Row>
                <MoneyRow label="Gross" amount={money(item.gross_minor, item.currency)} />
                <MoneyRow label="Commission" amount={`− ${money(item.commission_minor, item.currency)}`} />
                {item.payable_minor !== item.net_minor ? <MoneyRow label="Refund adjustment" amount={`− ${money(item.net_minor - item.payable_minor, item.currency)}`} /> : null}
                <Divider />
                <MoneyRow label={item.state === "paid" ? "Paid" : "Payable"} amount={money(item.payable_minor, item.currency)} strong />
                {item.hold_reason ? <Txt variant="small">On hold: {item.hold_reason}</Txt> : null}
                {item.failure_reason ? <Txt variant="small">Payout failed: {item.failure_reason}. Our finance team has been alerted and will retry.</Txt> : null}
                {item.paid_at ? (
                  <Txt variant="caption">
                    PAID {when(item.paid_at).toUpperCase()}
                    {item.provider_ref ? ` · REF ${item.provider_ref}` : ""}
                  </Txt>
                ) : null}
              </Card>
            ))
          )}
          <Button label="Statements and receipts" variant="secondary" icon="file-text" onPress={() => router.push("/payments")} />
        </Screen>
      )}
    </QueryBoundary>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", gap: space[3] },
  stat: { flex: 1 },
});
