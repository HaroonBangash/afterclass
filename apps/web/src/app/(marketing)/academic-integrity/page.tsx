import type { Metadata } from "next";
import { PolicyPage } from "@/components/marketing/policy-page";
import { POLICIES } from "@/content/policies";

const policy = POLICIES.academic_integrity;

export const metadata: Metadata = {
  title: `${policy.title} (draft)`,
  description: `Draft template, not yet in force. ${policy.summary}`,
  alternates: { canonical: policy.path },
};

export default function AcademicIntegrityPage() {
  return <PolicyPage policy={policy} />;
}
