import type { OrganisationView } from "@afterclass/api-client";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Button, Card, ErrorBanner, Input, KeyValue, QueryBoundary, Screen, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useQuery } from "@/lib/query";

export default function OrgSettings() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  const query = useQuery(() => api.organisations.get(orgId), [orgId], { refetchOnFocus: false });
  return (
    <>
      <Stack.Screen options={{ title: "Organisation settings" }} />
      <QueryBoundary query={query}>{(org) => <SettingsForm org={org} />}</QueryBoundary>
    </>
  );
}

/** The form starts from the loaded organisation; only owners are given this data by the server. */
function SettingsForm({ org }: { org: OrganisationView }) {
  const { refresh } = useAuth();
  const action = useAction();
  const [tradingName, setTradingName] = useState(org.trading_name ?? "");
  const [website, setWebsite] = useState(org.website ?? "");
  const [billingEmail, setBillingEmail] = useState(org.billing_email);
  const [billingAddress, setBillingAddress] = useState(org.billing_address ?? "");
  const [vatNumber, setVatNumber] = useState(org.vat_number ?? "");

  const save = async () => {
    const ok = await action.run(() =>
      api.organisations.update(org.id, {
        tradingName: tradingName.trim() || undefined,
        website: website.trim() || undefined,
        billingEmail: billingEmail.trim(),
        billingAddress: billingAddress.trim() || undefined,
        vatNumber: vatNumber.trim() || undefined,
      }),
    );
    if (ok) {
      await refresh();
      router.back();
    }
  };

  return (
    <Screen footer={<Button label="Save" loading={action.busy} onPress={() => void save()} sticker />}>
      <Card>
        <KeyValue label="Legal name" value={org.legal_name} />
        <KeyValue label="Registration number" value={org.registration_number} />
        <Txt variant="small" muted>
          The legal name and registration are part of your verification. Contact support to change them.
        </Txt>
      </Card>
      <ErrorBanner error={action.error} />
      <Input label="Trading name" value={tradingName} onChangeText={setTradingName} maxLength={160} error={action.fields.tradingName} />
      <Input label="Website" value={website} onChangeText={setWebsite} autoCapitalize="none" keyboardType="url" error={action.fields.website} />
      <Input label="Billing email" hint="Invoices are addressed here." value={billingEmail} onChangeText={setBillingEmail} autoCapitalize="none" keyboardType="email-address" error={action.fields.billingEmail} />
      <TextArea label="Billing address" value={billingAddress} onChangeText={setBillingAddress} maxLength={400} error={action.fields.billingAddress} />
      <Input label="VAT number (optional)" value={vatNumber} onChangeText={setVatNumber} maxLength={40} error={action.fields.vatNumber} />
    </Screen>
  );
}
