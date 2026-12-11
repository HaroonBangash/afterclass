"use client";

import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import type { FormAction } from "@/lib/action-state";

const TOPICS = [
  { value: "project", label: "Start a project (AfterClass Solutions)" },
  { value: "general", label: "General question" },
  { value: "students", label: "I am a student" },
  { value: "talent", label: "Becoming an expert" },
  { value: "partners", label: "AfterClass Partners" },
  { value: "press", label: "Press or research" },
  { value: "safety", label: "Safety or integrity concern" },
  { value: "privacy", label: "Privacy or my data" },
];

export function ContactForm({ action, defaultTopic }: { action: FormAction; defaultTopic?: string }) {
  return (
    <ActionForm action={action} className="space-y-5" resetOnSuccess>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="name" label="Your name" autoComplete="name" required maxLength={80} />
        <Field name="email" label="Email address" type="email" autoComplete="email" inputMode="email" required hint="So that we can reply." />
      </div>
      <Select name="topic" label="What is it about?" options={TOPICS} placeholder="Choose a topic" defaultValue={defaultTopic ?? ""} required />
      <TextArea name="message" label="Your message" rows={7} required maxLength={4000} hint="Please do not include passwords, payment details or anyone else's personal information." />
      {/* Honeypot: hidden from people and from assistive technology; only automated form-fillers complete it. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Company website
          <input type="text" name="company_website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <SubmitButton pendingLabel="Sending…">Send message</SubmitButton>
    </ActionForm>
  );
}
