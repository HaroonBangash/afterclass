import { POST_KINDS, screenText, type PostKind } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, CheckRow, Chips, ErrorBanner, Input, QueryBoundary, Screen, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useQuery } from "@/lib/query";
import { colors } from "@/theme";

const KIND_LABEL: Record<PostKind, string> = { discussion: "Discussion", question: "Question", resource: "Resource", win: "Small win" };

export default function NewPost() {
  const params = useLocalSearchParams<{ group?: string }>();
  const groups = useQuery(async () => [...(await api.community.groups()), ...(await api.community.groups({ kind: "study_group", mine: true }))], []);
  const action = useAction();
  const [group, setGroup] = useState<string | null>(params.group ?? null);
  const [kind, setKind] = useState<PostKind>("discussion");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [ack, setAck] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});
  const screening = useMemo(() => screenText("community", title, body, link), [title, body, link]);

  const submit = async () => {
    const errors: Record<string, string> = {};
    if (!group) errors.group = "Choose where to post.";
    if (!ack) errors.rulesAck = "Confirm your post follows the community guidelines.";
    setLocal(errors);
    if (!group || !ack) return;
    const result = await action.run(() => api.community.createPost(group, { kind, title: title.trim(), body: body.trim(), linkUrl: link.trim() || undefined, rulesAck: true }));
    if (result) router.replace(`/community/post/${result.id}`);
  };
  const errors = { ...action.fields, ...local };

  return (
    <>
      <Stack.Screen options={{ title: "New post" }} />
      <QueryBoundary query={groups}>
        {(list) => (
          <Screen footer={<Button label="Post" loading={action.busy} onPress={() => void submit()} sticker />}>
            <VerifyEmailBanner />
            <ErrorBanner error={action.error} />
            <Chips label="Where?" options={list.map((g) => ({ value: g.slug, label: g.name }))} value={group} onChange={setGroup} error={errors.group} />
            <Chips label="What kind of post?" options={POST_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} value={kind} onChange={(value) => setKind(value ?? "discussion")} />
            <Input label="Title" value={title} onChangeText={setTitle} maxLength={140} error={errors.title} />
            <TextArea label={kind === "question" ? "What are you stuck on?" : "What would you like to share?"} value={body} onChangeText={setBody} maxLength={6000} error={errors.body} />
            {kind === "resource" ? <Input label="Link (optional)" hint="A full https:// link to an original or openly licensed resource." value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" error={errors.linkUrl} /> : null}
            {screening.flags.length > 0 ? (
              <Banner tone="warning" title={screening.verdict === "likely_prohibited" ? "This may be held for a moderator" : "Check this against the guidelines"}>
                {screening.flags.map((flag) => (
                  <Txt key={flag.rule} variant="small" color={colors.warningInk}>
                    • {flag.guidance}
                  </Txt>
                ))}
              </Banner>
            ) : null}
            <CheckRow
              label="My post contains no private information, no restricted course materials and no request or offer to complete assessed work."
              checked={ack}
              onChange={setAck}
              error={errors.rulesAck}
            />
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}
