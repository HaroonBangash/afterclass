"use server";

import { createHash } from "node:crypto";
import { emailSchema } from "@afterclass/core";
import { support } from "@afterclass/server";
import { z } from "zod";
import { run, str, type ActionState } from "@/lib/actions";
import { requestMeta } from "@/lib/session";

const TOPICS = ["project", "general", "students", "talent", "partners", "press", "safety", "privacy"] as const;

const TOPIC_LABEL: Record<(typeof TOPICS)[number], string> = {
  project: "Project enquiry (AfterClass Solutions)",
  general: "General question",
  students: "Question from a student",
  talent: "Becoming an expert",
  partners: "AfterClass Partners enquiry",
  press: "Press or research",
  safety: "Safety or integrity concern",
  privacy: "Privacy or my data",
};

const contactSchema = z.object({
  name: z.string().trim().min(2, "Tell us your name").max(80),
  email: emailSchema,
  topic: z.enum(TOPICS, { message: "Choose a topic" }),
  message: z.string().trim().min(20, "Please write at least a sentence or two").max(4000, "Please keep it under 4,000 characters"),
});

/**
 * Public contact form. Validates, rate-limits by client address (in the service)
 * and emails the support inbox. Nothing is stored except an audit line without the message.
 */
export async function sendContactMessage(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    // Honeypot: real people never see or fill this field. Bots get a quiet success.
    if (str(formData, "company_website") !== "") {
      return { ok: true, message: "Thank you. Your message has been sent." };
    }
    const input = contactSchema.parse({
      name: str(formData, "name"),
      email: str(formData, "email"),
      topic: str(formData, "topic"),
      message: str(formData, "message"),
    });
    const { ip } = await requestMeta();
    // The service keys its rate limit on this value and stores it, so pass a digest rather than the raw address.
    const client = ip ? createHash("sha256").update(`contact:${ip}`).digest("hex").slice(0, 32) : null;
    await support.submitContactMessage({ name: input.name, email: input.email, topic: TOPIC_LABEL[input.topic], message: input.message }, { ip: client });
    return { ok: true, message: "Thank you. Your message has been sent and we will reply by email." };
  });
}
