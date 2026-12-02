import type { AvailabilitySlot, MyTalentProfile } from "@afterclass/api-client";
import { WEEKDAYS, minutesToClock } from "@afterclass/core";
import { Stack } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { Button, Card, Chips, ErrorBanner, Icon, Input, QueryBoundary, Row, Screen, SectionTitle, Sheet, StatusPill, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { confirm, useAction, useQuery, type Query } from "@/lib/query";
import { colors, layout } from "@/theme";

const HOURS = Array.from({ length: 17 }, (_, i) => (i + 6) * 60); // 06:00 – 22:00
const KINDS = [
  { value: "qualification", label: "Qualification" },
  { value: "experience", label: "Teaching or work experience" },
  { value: "portfolio", label: "Portfolio" },
] as const;

/** Weekly availability (in the specialist's own time zone) and background items shown on the public profile. */
export default function Availability() {
  const query = useQuery(() => api.talent.profile(), []);
  return (
    <>
      <Stack.Screen options={{ title: "Availability and background" }} />
      <QueryBoundary query={query}>
        {(profile) =>
          profile === null ? (
            <Screen>
              <Txt muted>Start your talent profile first.</Txt>
            </Screen>
          ) : (
            <Editor profile={profile} query={query} />
          )
        }
      </QueryBoundary>
    </>
  );
}

function Editor({ profile, query }: { profile: MyTalentProfile; query: Query<MyTalentProfile | null> }) {
  const action = useAction();
  const [slots, setSlots] = useState<AvailabilitySlot[]>(profile.availability);
  const [dirty, setDirty] = useState(false);
  const [day, setDay] = useState<number | null>(0);
  const [start, setStart] = useState<number | null>(17 * 60);
  const [end, setEnd] = useState<number | null>(20 * 60);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("qualification");
  const [title, setTitle] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [description, setDescription] = useState("");
  const [startYear, setStartYear] = useState("");
  const [endYear, setEndYear] = useState("");

  const addSlot = () => {
    if (day === null || start === null || end === null) return;
    if (end <= start) {
      Alert.alert("Check the times", "The end time must be after the start time.");
      return;
    }
    setSlots((current) => [...current, { weekday: day, start_minute: start, end_minute: end }].sort((a, b) => a.weekday - b.weekday || a.start_minute - b.start_minute));
    setDirty(true);
  };

  const saveSlots = async () => {
    const ok = await action.run(() => api.talent.setAvailability(slots.map((s) => ({ weekday: s.weekday, startMinute: s.start_minute, endMinute: s.end_minute }))), { alertOnError: true });
    if (ok) {
      setDirty(false);
      await query.reload();
    }
  };

  const addItem = async () => {
    const ok = await action.run(() =>
      api.talent.addPortfolioItem({
        kind,
        title: title.trim(),
        organisation: organisation.trim() || undefined,
        description: description.trim() || undefined,
        startYear: startYear ? Number(startYear) : undefined,
        endYear: endYear ? Number(endYear) : undefined,
      }),
    );
    if (ok) {
      setAdding(false);
      setTitle("");
      setOrganisation("");
      setDescription("");
      setStartYear("");
      setEndYear("");
      await query.reload();
    }
  };

  return (
            <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
              <SectionTitle title="Weekly availability" />
              <Txt variant="small" muted>
                Times are in your time zone ({profile.timezone}). Learners see them converted when you agree a session.
              </Txt>
              {slots.length === 0 ? (
                <Txt variant="small" muted>
                  No regular hours yet.
                </Txt>
              ) : (
                slots.map((slot, index) => (
                  <Row key={`${slot.weekday}-${slot.start_minute}-${index}`} style={styles.slot}>
                    <Txt style={styles.flex}>
                      {WEEKDAYS[slot.weekday]} · {minutesToClock(slot.start_minute)}–{minutesToClock(slot.end_minute)}
                    </Txt>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${WEEKDAYS[slot.weekday]} ${minutesToClock(slot.start_minute)}`}
                      onPress={() => {
                        setSlots((current) => current.filter((_, i) => i !== index));
                        setDirty(true);
                      }}
                      style={styles.remove}
                    >
                      <Icon name="x" size={18} color={colors.dangerInk} />
                    </Pressable>
                  </Row>
                ))
              )}
              <Card accent="wash">
                <Chips label="Day" options={WEEKDAYS.map((name, index) => ({ value: index, label: name.slice(0, 3) }))} value={day} onChange={setDay} />
                <Chips label="From" options={HOURS.map((m) => ({ value: m, label: minutesToClock(m) }))} value={start} onChange={setStart} />
                <Chips label="Until" options={HOURS.map((m) => ({ value: m + 60, label: minutesToClock(m + 60) }))} value={end} onChange={setEnd} />
                <Button label="Add this slot" variant="secondary" compact icon="plus" onPress={addSlot} />
              </Card>
              <Button label={dirty ? "Save availability" : "Availability saved"} loading={action.busy} disabled={!dirty} onPress={() => void saveSlots()} />

              <SectionTitle title="Qualifications and experience" action={{ label: "Add", onPress: () => setAdding(true) }} />
              {profile.portfolio.length === 0 ? (
                <Txt variant="small" muted>
                  Add the qualifications and experience that support the subjects you teach.
                </Txt>
              ) : (
                profile.portfolio.map((item) => (
                  <Card key={item.id}>
                    <Row style={{ justifyContent: "space-between" }}>
                      <Txt variant="bodyStrong" style={styles.flex}>
                        {item.title}
                      </Txt>
                      {item.verified ? <StatusPill label="Verified" tone="positive" /> : <StatusPill label="Not yet verified" tone="neutral" />}
                    </Row>
                    <Txt variant="small" muted>
                      {[item.organisation, item.start_year ? `${item.start_year}${item.end_year ? `–${item.end_year}` : "–present"}` : null].filter(Boolean).join(" · ")}
                    </Txt>
                    {item.description ? <Txt variant="small">{item.description}</Txt> : null}
                    <Button
                      label="Remove"
                      variant="ghost"
                      compact
                      onPress={() => confirm("Remove this item?", item.title, "Remove", () => void action.run(() => api.talent.removePortfolioItem(item.id), { alertOnError: true }).then(() => query.reload()), true)}
                    />
                  </Card>
                ))
              )}

              <Sheet visible={adding} onClose={() => setAdding(false)} title="Add background">
                <ErrorBanner error={action.error} />
                <Chips label="Type" options={KINDS} value={kind} onChange={(v) => setKind(v ?? "qualification")} />
                <Input label="Title" value={title} onChangeText={setTitle} maxLength={140} error={action.fields.title} placeholder="MSc Statistics" />
                <Input label="Institution or organisation (optional)" value={organisation} onChangeText={setOrganisation} maxLength={140} />
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={styles.flex}>
                    <Input label="From year" value={startYear} onChangeText={(v) => setStartYear(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" error={action.fields.startYear} />
                  </View>
                  <View style={styles.flex}>
                    <Input label="To year" value={endYear} onChangeText={(v) => setEndYear(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" error={action.fields.endYear} />
                  </View>
                </View>
                <TextArea label="Details (optional)" value={description} onChangeText={setDescription} maxLength={800} />
                <Button label="Add" loading={action.busy} disabled={title.trim().length < 3} onPress={() => void addItem()} />
              </Sheet>
            </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  slot: { minHeight: layout.touchTarget, paddingHorizontal: 12, backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.line },
  remove: { width: layout.touchTarget, height: layout.touchTarget, alignItems: "center", justifyContent: "center" },
});
