import { Stack, router } from "expo-router";
import { useState } from "react";
import { GroupCard } from "@/components/cards";
import { SubjectPicker, VerifyEmailBanner } from "@/components/shared";
import { Button, EmptyState, ErrorBanner, Input, QueryBoundary, Screen, Segmented, Sheet, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useQuery } from "@/lib/query";

/** Peer study groups: small, member-run and capacity-limited. Posts inside are visible to members only. */
export default function StudyGroups() {
  const [view, setView] = useState<"all" | "mine">("all");
  const query = useQuery(() => api.community.groups({ kind: "study_group", mine: view === "mine" }), [view]);
  const action = useAction();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState<string | null>(null);
  const [capacity, setCapacity] = useState("8");
  const [meetingNote, setMeetingNote] = useState("");

  const create = async () => {
    const result = await action.run(() =>
      api.community.createStudyGroup({ name: name.trim(), description: description.trim(), subjectSlug: subject ?? undefined, capacity: Math.min(Math.max(Number(capacity) || 8, 2), 50), meetingNote: meetingNote.trim() || undefined }),
    );
    if (result) {
      setCreating(false);
      router.push(`/community/group/${result.slug}`);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Study groups" }} />
      <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
        <Txt muted>Learn alongside other students. Study groups are for working things out together, never for sharing or completing assessed work.</Txt>
        <VerifyEmailBanner />
        <Button label="Start a study group" icon="plus" onPress={() => setCreating(true)} />
        <Segmented
          options={[
            { value: "all", label: "Open groups" },
            { value: "mine", label: "My groups" },
          ]}
          value={view}
          onChange={setView}
        />
        <QueryBoundary
          query={query}
          isEmpty={(groups) => groups.length === 0}
          empty={<EmptyState doodle="together" title={view === "mine" ? "You have not joined a study group" : "No study groups yet"} body="Start one for your module or topic and invite classmates to find it here." />}
        >
          {(groups) => (
            <>
              {groups.map((group) => (
                <GroupCard key={group.id} group={group} />
              ))}
            </>
          )}
        </QueryBoundary>
      </Screen>

      <Sheet visible={creating} onClose={() => setCreating(false)} title="Start a study group">
        <ErrorBanner error={action.error} />
        <Input label="Name" value={name} onChangeText={setName} maxLength={80} error={action.fields.name} />
        <TextArea label="What will you work on together?" value={description} onChangeText={setDescription} maxLength={800} error={action.fields.description} />
        <SubjectPicker value={subject} onChange={setSubject} />
        <Input label="Maximum members" value={capacity} onChangeText={(v) => setCapacity(v.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" error={action.fields.capacity} />
        <Input label="When do you meet? (optional)" value={meetingNote} onChangeText={setMeetingNote} maxLength={200} placeholder="Thursdays 5pm, library level 2" />
        <Button label="Create group" loading={action.busy} disabled={name.trim().length < 4 || description.trim().length < 20} onPress={() => void create()} />
      </Sheet>
    </>
  );
}
