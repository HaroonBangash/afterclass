import type { ProposalView } from "@afterclass/api-client";
import { Stack } from "expo-router";
import { FlatList, RefreshControl, StyleSheet } from "react-native";
import { ProposalCard } from "@/components/cards";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { api } from "@/lib/api";
import { confirm, useAction, useQuery } from "@/lib/query";
import { colors, space } from "@/theme";

export default function MyProposals() {
  const query = useQuery(() => api.proposals.mine({ limit: 50 }), []);
  const action = useAction();
  return (
    <>
      <Stack.Screen options={{ title: "My proposals" }} />
      {query.data === undefined ? (
        query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refresh()} />
        ) : (
          <LoadingState />
        )
      ) : (
        <FlatList<ProposalView>
          data={query.data}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => void query.refresh()} tintColor={colors.grape} />}
          ListEmptyComponent={<EmptyState doodle="spark" title="No proposals yet" body="When you propose on an opportunity it appears here with its review and selection status." />}
          renderItem={({ item }) => (
            <ProposalCard
              proposal={item}
              onWithdraw={() =>
                confirm("Withdraw this proposal?", "The buyer will no longer be able to select it.", "Withdraw", () => {
                  void action.run(() => api.proposals.withdraw(item.id), { alertOnError: true }).then(() => query.reload());
                }, true)
              }
            />
          )}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({ list: { padding: space[4], gap: space[3], paddingBottom: space[10], flexGrow: 1 } });
