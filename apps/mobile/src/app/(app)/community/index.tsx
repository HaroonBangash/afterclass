import { Stack } from "expo-router";
import { CommunityPanel } from "@/components/panels";

/** The community for people whose current workspace has no Community tab (talent and partner staff). */
export default function Community() {
  return (
    <>
      <Stack.Screen options={{ title: "Community" }} />
      <CommunityPanel />
    </>
  );
}
