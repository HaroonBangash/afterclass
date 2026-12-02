import { ORG_TYPES, type OrgType } from "@afterclass/core";
import { Stack, router } from "expo-router";
import { useState } from "react";
import { VerifyEmailBanner } from "@/components/shared";
import { Banner, Button, CheckRow, Chips, ErrorBanner, Input, Screen, TextArea, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useAction } from "@/lib/query";

/** AUTH-06: a business applies at organisation level and is verified before it can post or pay. */
export default function PartnerApply() {
  const me = useMe();
  const { refresh, selectWorkspace } = useAuth();
  const action = useAction();
  const [legalName, setLegalName] = useState("");
  const [tradingName, setTradingName] = useState("");
  const [country, setCountry] = useState("GB");
  const [orgType, setOrgType] = useState<OrgType | null>(null);
  const [website, setWebsite] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [services, setServices] = useState("");
  const [authorisation, setAuthorisation] = useState("");
  const [role, setRole] = useState("");
  const [billingEmail, setBillingEmail] = useState(me.session.email);
  const [authority, setAuthority] = useState(false);
  const [integrity, setIntegrity] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = async () => {
    const errors: Record<string, string> = {};
    if (!orgType) errors.orgType = "Choose the kind of organisation.";
    if (!authority) errors.authorityConfirmed = "Confirm you are authorised to act for this organisation.";
    if (!integrity) errors.integrityConfirmed = "Confirm the organisation does not provide prohibited services.";
    setLocal(errors);
    if (!orgType || !authority || !integrity) return;
    const result = await action.run(() =>
      api.organisations.apply({
        legalName: legalName.trim(),
        tradingName: tradingName.trim() || undefined,
        country: country.trim().toUpperCase(),
        orgType,
        website: website.trim() || undefined,
        registrationNumber: registrationNumber.trim() || undefined,
        serviceDescription: services.trim(),
        learnerAuthorisationProcess: authorisation.trim(),
        representativeRole: role.trim(),
        billingEmail: billingEmail.trim(),
        authorityConfirmed: true,
        integrityConfirmed: true,
      }),
    );
    if (result) {
      await refresh();
      selectWorkspace({ kind: "partner", orgId: result.orgId });
      router.replace(`/partner/${result.orgId}`);
    }
  };
  const errors = { ...action.fields, ...local };

  return (
    <>
      <Stack.Screen options={{ title: "Partner application" }} />
      <Screen footer={<Button label="Submit for verification" loading={action.busy} onPress={() => void submit()} sticker />}>
        <Txt variant="title" accessibilityRole="header">
          AfterClass Partners
        </Txt>
        <Txt muted>For tutoring agencies, language schools, education consultancies and training providers who arrange legitimate teaching for their own authorised learners.</Txt>
        <Banner tone="info" title="Every organisation is verified">
          We check your business identity and the services you actually offer. Organisations that provide completed assessments or exam assistance are declined, and partner requests pass the same review as student requests.
        </Banner>
        <VerifyEmailBanner />
        <ErrorBanner error={action.error} />
        <Input label="Legal name" value={legalName} onChangeText={setLegalName} maxLength={160} error={errors.legalName} />
        <Input label="Trading name (optional)" value={tradingName} onChangeText={setTradingName} maxLength={160} error={errors.tradingName} />
        <Chips label="Type of organisation" options={ORG_TYPES} value={orgType} onChange={setOrgType} error={errors.orgType} />
        <Input label="Country (two-letter code)" value={country} onChangeText={(v) => setCountry(v.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase())} autoCapitalize="characters" maxLength={2} error={errors.country} />
        <Input label="Website (optional)" hint="A public site that describes your services helps us verify you faster." value={website} onChangeText={setWebsite} autoCapitalize="none" keyboardType="url" placeholder="https://" error={errors.website} />
        <Input label="Company registration number (optional)" value={registrationNumber} onChangeText={setRegistrationNumber} maxLength={60} error={errors.registrationNumber} />
        <TextArea label="What services do you provide to learners?" hint="At least 80 characters." value={services} onChangeText={setServices} maxLength={2000} error={errors.serviceDescription} />
        <TextArea
          label="How do your learners authorise this support?"
          hint="For example a signed service agreement that names third-party tutors."
          value={authorisation}
          onChangeText={setAuthorisation}
          maxLength={1500}
          error={errors.learnerAuthorisationProcess}
        />
        <Input label="Your role in the organisation" value={role} onChangeText={setRole} maxLength={100} placeholder="Director" error={errors.representativeRole} />
        <Input label="Billing email" value={billingEmail} onChangeText={setBillingEmail} autoCapitalize="none" keyboardType="email-address" error={errors.billingEmail} />
        <CheckRow label="I am authorised to act for this organisation." checked={authority} onChange={setAuthority} error={errors.authorityConfirmed} />
        <CheckRow
          label="This organisation does not provide completed assessed work, exam assistance, impersonation or fabricated research, and will not request them through AfterClass."
          checked={integrity}
          onChange={setIntegrity}
          error={errors.integrityConfirmed}
        />
      </Screen>
    </>
  );
}
