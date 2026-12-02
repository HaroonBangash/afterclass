import { LANGUAGES, SUBJECT_CATEGORIES } from "@afterclass/core";
import { Stack, router } from "expo-router";
import type { MyTalentProfile } from "@afterclass/api-client";
import { useState } from "react";
import { VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, ErrorBanner, Input, MultiChips, QueryBoundary, Screen, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { deviceTimezone, parsePounds } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";

const SUBJECTS = SUBJECT_CATEGORIES.flatMap((c) => c.subjects.map((s) => ({ value: s.slug as string, label: s.name as string })));
const LANGUAGE_OPTIONS = LANGUAGES.map((l) => ({ value: l as string, label: l as string }));

/** The specialist's professional profile. Saving it never verifies anyone: that takes a staff decision. */
export default function TalentProfile() {
  const query = useQuery(() => api.talent.profile(), [], { refetchOnFocus: false });
  return (
    <>
      <Stack.Screen options={{ title: "Talent profile" }} />
      <QueryBoundary query={query}>{(profile) => <ProfileForm profile={profile} />}</QueryBoundary>
    </>
  );
}

function ProfileForm({ profile }: { profile: MyTalentProfile | null }) {
  const me = useMe();
  const { refresh } = useAuth();
  const action = useAction();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? me.session.displayName);
  const [headline, setHeadline] = useState(profile?.headline ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [qualifications, setQualifications] = useState(profile?.qualifications ?? "");
  const [experience, setExperience] = useState(profile?.teaching_experience ?? "");
  const [languages, setLanguages] = useState<string[]>(profile && profile.languages.length > 0 ? profile.languages : ["English"]);
  const [rate, setRate] = useState(profile?.hourly_rate_minor ? (profile.hourly_rate_minor / 100).toFixed(2).replace(/[.]00$/, "") : "");
  const [skills, setSkills] = useState<string[]>(profile?.skills.map((s) => s.slug) ?? []);
  const approved = profile?.verification_status === "approved";

  const save = async (next: "stay" | "evidence") => {
    const hourlyRateMinor = parsePounds(rate);
    const ok = await action.run(async () => {
      // A student who decides to teach starts a talent application first.
      if (!profile) await api.talent.start();
      await api.talent.saveProfile({
        displayName: displayName.trim(),
        headline: headline.trim(),
        bio: bio.trim(),
        qualifications: qualifications.trim(),
        teachingExperience: experience.trim(),
        languages,
        hourlyRateMinor: hourlyRateMinor ?? 0,
        timezone: profile?.timezone ?? deviceTimezone(me.session.timezone),
        skills,
      });
      return true;
    });
    if (ok) {
      await refresh();
      if (next === "evidence") router.replace("/talent-setup/apply");
      else router.back();
    }
  };

  return (
      <Screen
        footer={
          <>
            <Button label="Save profile" loading={action.busy} onPress={() => void save("stay")} sticker />
            {!approved ? <Button label="Save and continue to verification" variant="secondary" onPress={() => void save("evidence")} /> : null}
          </>
        }
      >
        <VerifyEmailBanner />
        {!profile ? (
          <Banner tone="info" title="Become an AfterClass expert">
            Tell learners how you teach, then submit evidence of your expertise. Our team reviews every application; nobody is shown as verified until then.
          </Banner>
        ) : approved ? (
          <Banner tone="info" title="You are verified">
            Skills you add now stay unverified, and are not shown or matched, until our team has confirmed them.
          </Banner>
        ) : null}
        <ErrorBanner error={action.error} />
        <Input label="Display name" value={displayName} onChangeText={setDisplayName} maxLength={60} error={action.fields.displayName} />
        <Input label="Headline" hint="One line, for example “Statistics and Python tutor with six years of teaching”." value={headline} onChangeText={setHeadline} maxLength={120} error={action.fields.headline} />
        <TextArea label="About your teaching" hint="At least 80 characters. Describe how you help people learn. Do not promise grades." value={bio} onChangeText={setBio} maxLength={2000} error={action.fields.bio} />
        <TextArea label="Qualifications" value={qualifications} onChangeText={setQualifications} maxLength={1500} error={action.fields.qualifications} />
        <TextArea label="Teaching experience" value={experience} onChangeText={setExperience} maxLength={1500} error={action.fields.teachingExperience} />
        <MultiChips label="Subjects you teach" hint="Up to 10. Each is checked against your evidence." options={SUBJECTS} values={skills} onChange={setSkills} max={10} error={action.fields.skills} />
        {profile && profile.skills.some((s) => !s.verified) && approved ? (
          <Txt variant="small" muted>
            Awaiting verification: {profile.skills.filter((s) => !s.verified).map((s) => s.name).join(", ")}
          </Txt>
        ) : null}
        <MultiChips label="Languages you teach in" options={LANGUAGE_OPTIONS} values={languages} onChange={setLanguages} max={8} error={action.fields.languages} />
        <Input label="Usual hourly rate (£)" hint="Between £10 and £500. You set the price on each proposal." value={rate} onChangeText={setRate} keyboardType="decimal-pad" error={action.fields.hourlyRateMinor} />
      </Screen>
  );
}
