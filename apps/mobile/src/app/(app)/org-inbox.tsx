import { Stack, useLocalSearchParams } from "expo-router";
import { InboxPanel } from "@/components/panels";

/** An organisation's conversations with specialists. Visible to owners and coordinators only. */
export default function OrgInbox() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Messages" }} />
      <InboxPanel orgId={orgId} />
    </>
  );
}
