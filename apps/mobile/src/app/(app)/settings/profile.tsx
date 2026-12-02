import { STUDY_LEVELS, SUBJECT_CATEGORIES, type StudyLevel } from "@afterclass/core";
import { Stack, router } from "expo-router";
import { useState } from "react";
import { Button, Chips, ErrorBanner, Input, MultiChips, Screen, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useAction } from "@/lib/query";

const SUBJECTS = SUBJECT_CATEGORIES.flatMap((c) => c.subjects.map((s) => ({ value: s.slug as string, label: s.name as string })));

export default function EditProfile() {
  const { profile } = useMe();
  const { refresh } = useAuth();
  const action = useAction();
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio);
  const [institution, setInstitution] = useState(profile.institution ?? "");
  const [studyLevel, setStudyLevel] = useState<StudyLevel | null>((profile.study_level as StudyLevel | null) ?? null);
  const [interests, setInterests] = useState<string[]>(profile.interests);

  const save = async () => {
    const ok = await action.run(() =>
      api.me.update({ displayName: displayName.trim(), bio: bio.trim(), institution: institution.trim() || undefined, studyLevel: studyLevel ?? undefined, interests, timezone: profile.timezone, country: profile.country ?? undefined }),
    );
    if (ok) {
      await refresh();
      router.back();
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Edit profile" }} />
      <Screen footer={<Button label="Save" loading={action.busy} onPress={() => void save()} sticker />}>
        <ErrorBanner error={action.error} />
        <Input label="Name" hint="Shown on your posts. Buyers and specialists see only your first name." value={displayName} onChangeText={setDisplayName} maxLength={60} error={action.fields.displayName} />
        <TextArea label="About you (optional)" value={bio} onChangeText={setBio} maxLength={600} error={action.fields.bio} />
        <Input label="University or college (optional)" value={institution} onChangeText={setInstitution} maxLength={120} error={action.fields.institution} />
        <Chips label="Level of study" options={STUDY_LEVELS} value={studyLevel} onChange={setStudyLevel} allowClear />
        <MultiChips label="What are you interested in?" hint="Used to suggest communities and experts. Optional." options={SUBJECTS} values={interests} onChange={setInterests} max={12} />
      </Screen>
    </>
  );
}
