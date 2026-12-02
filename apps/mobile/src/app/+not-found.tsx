import { Stack, router } from "expo-router";
import { Button, EmptyState, Screen } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <Stack.Screen options={{ title: "Not found" }} />
      <Screen edges={["top", "bottom", "left", "right"]}>
        <EmptyState doodle="bubble" title="We could not find that screen" body="The link may be out of date, or it may open something that only exists on the website." />
        <Button label="Go home" onPress={() => router.replace("/")} />
      </Screen>
    </>
  );
}
