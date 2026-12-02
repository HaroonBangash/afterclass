import { SUPPORT_CATEGORIES, type SupportCategory } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Banner, Button, Chips, ErrorBanner, Input, Screen, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/query";

export default function NewTicket() {
  const { orgId, bookingId } = useLocalSearchParams<{ orgId?: string; bookingId?: string }>();
  const action = useAction();
  const [category, setCategory] = useState<SupportCategory | null>(bookingId ? "booking" : null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const submit = async () => {
    if (!category) return;
    const result = await action.run(() => api.support.create({ category, subject: subject.trim(), body: body.trim(), orgId: orgId || undefined, bookingId: bookingId || undefined }));
    if (result) router.replace(`/support/${result.id}`);
  };

  return (
    <>
      <Stack.Screen options={{ title: "Ask for help" }} />
      <Screen footer={<Button label="Send to support" loading={action.busy} disabled={!category || subject.trim().length < 5 || body.trim().length < 20} onPress={() => void submit()} sticker />}>
        <ErrorBanner error={action.error} />
        {category === "safety" ? (
          <Banner tone="warning" title="If someone is in immediate danger, contact the emergency services first.">
            Safety and integrity concerns are prioritised by our team.
          </Banner>
        ) : null}
        <Chips label="What is it about?" options={SUPPORT_CATEGORIES} value={category} onChange={setCategory} error={action.fields.category} />
        <Input label="Subject" value={subject} onChangeText={setSubject} maxLength={140} error={action.fields.subject} />
        <TextArea label="How can we help?" hint="Please do not include passwords or card details." value={body} onChangeText={setBody} maxLength={4000} error={action.fields.body} />
      </Screen>
    </>
  );
}
