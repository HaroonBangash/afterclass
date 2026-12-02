import { Stack } from "expo-router";
import { AccountPanel } from "@/components/panels";

export default function Account() {
  return (
    <>
      <Stack.Screen options={{ title: "Account" }} />
      <AccountPanel />
    </>
  );
}
