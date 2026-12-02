import { Redirect } from "expo-router";
import { Button, EmptyState, Screen } from "@/components/ui";
import { useAuth, workspaceRoute } from "@/lib/auth";

/** Sends a signed-in person to the workspace they last used. */
export default function Entry() {
  const { workspace, signOut } = useAuth();
  if (workspace) return <Redirect href={workspaceRoute(workspace)} />;
  return (
    <Screen edges={["top", "bottom", "left", "right"]}>
      <EmptyState title="No workspace available" body="This account has no workspace on mobile. Staff accounts use the operations console on the web." />
      <Button label="Sign out" variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
