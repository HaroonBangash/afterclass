import type { EvidenceBody } from "@afterclass/api-client";
import * as DocumentPicker from "expo-document-picker";
import { Stack, router } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, Card, CheckRow, Chips, ErrorBanner, Input, QueryBoundary, Row, Screen, SectionTitle, StatusPill, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { verificationStatus, when } from "@/lib/format";
import { toApiError, useAction, useQuery } from "@/lib/query";

const EVIDENCE_KINDS = [
  { value: "qualification", label: "Qualification" },
  { value: "teaching", label: "Teaching experience" },
  { value: "identity", label: "Identity" },
  { value: "other", label: "Other" },
] as const;
type EvidenceKind = (typeof EVIDENCE_KINDS)[number]["value"];
const EVIDENCE_FILES = ["application/pdf", "image/png", "image/jpeg"];

interface Draft extends EvidenceBody {
  fileName?: string;
}

/**
 * Submit the talent application for human verification. Evidence is private:
 * only AfterClass verification staff can open it, never buyers.
 */
export default function Apply() {
  const { refresh } = useAuth();
  const query = useQuery(() => api.talent.profile(), []);
  const action = useAction();
  const [statement, setStatement] = useState("");
  const [integrity, setIntegrity] = useState(false);
  const [entitled, setEntitled] = useState(false);
  const [evidence, setEvidence] = useState<Draft[]>([]);
  const [kind, setKind] = useState<EvidenceKind>("qualification");
  const [description, setDescription] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [file, setFile] = useState<{ id: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);

  const pickFile = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: EVIDENCE_FILES, copyToCacheDirectory: true, multiple: false });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    setUploading(true);
    try {
      const stored = await api.files.upload({ uri: asset.uri, name: asset.name, type: asset.mimeType ?? "application/pdf" }, "verification_evidence");
      if (stored.scanState !== "clean") Alert.alert("File not accepted", stored.reason ?? "This file did not pass our safety checks.");
      else setFile({ id: stored.id, name: stored.name });
    } catch (cause) {
      Alert.alert("Upload failed", toApiError(cause).message);
    } finally {
      setUploading(false);
    }
  };

  const addEvidence = () => {
    const url = referenceUrl.trim();
    if (description.trim().length < 5) return;
    if (!url && !file) {
      Alert.alert("Add something we can check", "Attach a document or give a link our team can verify, such as a professional register entry.");
      return;
    }
    if (url && !/^https?:\/\/\S+\.\S+/i.test(url)) {
      Alert.alert("Check the link", "Enter a full web address starting with https://");
      return;
    }
    setEvidence((current) => [...current, { kind, description: description.trim(), referenceUrl: url || undefined, fileId: file?.id, fileName: file?.name }]);
    setDescription("");
    setReferenceUrl("");
    setFile(null);
  };

  const submit = async () => {
    const result = await action.run(() =>
      api.talent.submitApplication({
        statement: statement.trim(),
        integrityAgreement: true,
        rightToWorkConfirmed: true,
        evidence: evidence.map(({ fileName: _name, ...item }) => item),
      }),
    );
    if (result) {
      await refresh();
      await query.reload();
      Alert.alert("Application submitted", "Our verification team will review your evidence and let you know the outcome.");
      router.replace("/talent");
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: "Verification" }} />
      <QueryBoundary query={query}>
        {(profile) => {
          if (!profile) {
            return (
              <Screen>
                <Banner tone="info" title="Start with your profile" action={{ label: "Write my profile", onPress: () => router.replace("/talent-setup/profile") }}>
                  Tell learners how you teach, then come back here to submit evidence.
                </Banner>
              </Screen>
            );
          }
          const status = verificationStatus(profile.verification_status);
          const canSubmit = ["draft", "clarification", "rejected"].includes(profile.verification_status);
          const complete = profile.headline.length > 0 && profile.bio.length >= 80 && profile.qualifications.length > 0 && !!profile.hourly_rate_minor && profile.skills.length > 0;
          return (
            <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
              <Card>
                <Row style={{ justifyContent: "space-between" }}>
                  <Txt variant="heading">Verification status</Txt>
                  <StatusPill {...status} />
                </Row>
                {profile.latestCase ? (
                  <Txt variant="small" muted>
                    Submitted {when(profile.latestCase.submitted_at)}
                    {profile.latestCase.decided_at ? ` · decided ${when(profile.latestCase.decided_at)}` : ""}
                  </Txt>
                ) : null}
                {profile.latestCase?.decision_reason && ["clarification", "rejected"].includes(profile.verification_status) ? <Txt>{profile.latestCase.decision_reason}</Txt> : null}
              </Card>
              <VerifyEmailBanner />

              {profile.verification_status === "approved" ? (
                <Banner tone="positive" title="You are a verified AfterClass specialist">
                  Verified skills: {profile.skills.filter((s) => s.verified).map((s) => s.name).join(", ") || "none yet"}.
                </Banner>
              ) : profile.verification_status === "pending" ? (
                <Banner tone="info" title="Your application is being reviewed">
                  We check evidence carefully and cannot promise a timescale. You will be notified of the decision.
                </Banner>
              ) : profile.verification_status === "suspended" ? (
                <Banner tone="danger" title="Your talent profile is suspended" action={{ label: "Contact support", onPress: () => router.push("/support/new") }} />
              ) : null}
              {profile.verification_status === "rejected" ? (
                <Txt variant="small" muted>
                  You can re-apply below with new evidence, or contact support if you believe the decision was wrong.
                </Txt>
              ) : null}

              {canSubmit ? (
                <>
                  {!complete ? (
                    <Banner tone="warning" title="Complete your profile first" action={{ label: "Edit profile", onPress: () => router.push("/talent-setup/profile") }}>
                      A headline, an 80-character description, qualifications, at least one subject and an hourly rate are needed before you can submit.
                    </Banner>
                  ) : null}
                  <ErrorBanner error={action.error} />
                  <TextArea label="Why would you like to teach on AfterClass?" hint="At least 40 characters." value={statement} onChangeText={setStatement} maxLength={2000} error={action.fields.statement} />

                  <SectionTitle title="Evidence" />
                  <Txt variant="small" muted>
                    Evidence is stored privately and seen only by our verification team. It is never shown to learners or partners.
                  </Txt>
                  {evidence.map((item, index) => (
                    <Card key={index}>
                      <Txt variant="caption">{item.kind.toUpperCase()}</Txt>
                      <Txt variant="bodyStrong">{item.description}</Txt>
                      {item.referenceUrl ? <Txt variant="small">{item.referenceUrl}</Txt> : null}
                      {item.fileName ? <Txt variant="small">Attached: {item.fileName}</Txt> : null}
                      <Button label="Remove" variant="ghost" compact onPress={() => setEvidence((current) => current.filter((_, i) => i !== index))} />
                    </Card>
                  ))}
                  <Card accent="wash">
                    <Chips label="Type of evidence" options={EVIDENCE_KINDS} value={kind} onChange={(v) => setKind(v ?? "qualification")} />
                    <Input label="What is it?" value={description} onChangeText={setDescription} maxLength={500} placeholder="MSc certificate, verifiable with the university" />
                    <Input label="Link we can check (optional)" value={referenceUrl} onChangeText={setReferenceUrl} autoCapitalize="none" keyboardType="url" placeholder="https://" />
                    <Button label={file ? `Attached: ${file.name}` : "Attach a document (PDF or image)"} icon="paperclip" variant="secondary" compact loading={uploading} onPress={() => void pickFile()} />
                    <Button label="Add this evidence" compact disabled={description.trim().length < 5} onPress={addEvidence} />
                  </Card>

                  <CheckRow label="I agree to the Academic Integrity Policy: I will teach and coach, and will never complete assessed work, help in an exam, or promise grades." checked={integrity} onChange={setIntegrity} error={action.fields.integrityAgreement} />
                  <CheckRow label="I confirm I am entitled to provide these services and that the evidence I have given is genuine." checked={entitled} onChange={setEntitled} error={action.fields.rightToWorkConfirmed} />
                  <Button
                    label="Submit for verification"
                    loading={action.busy}
                    disabled={!complete || evidence.length === 0 || statement.trim().length < 40 || !integrity || !entitled}
                    onPress={() => void submit()}
                    sticker
                  />
                </>
              ) : null}
            </Screen>
          );
        }}
      </QueryBoundary>
    </>
  );
}
