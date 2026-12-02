import { TabLinks } from "@/components/ui/primitives";

export function SettingsNav({ current }: { current: "profile" | "security" | "notifications" | "privacy" | "moderation" }) {
  return (
    <TabLinks
      label="Settings sections"
      current={current}
      tabs={[
        { key: "profile", label: "Profile", href: "/app/settings" },
        { key: "security", label: "Sign-in & security", href: "/app/settings/security" },
        { key: "notifications", label: "Notifications", href: "/app/settings/notifications" },
        { key: "privacy", label: "Privacy & data", href: "/app/settings/privacy" },
        { key: "moderation", label: "Moderation", href: "/app/settings/moderation" },
      ]}
    />
  );
}
