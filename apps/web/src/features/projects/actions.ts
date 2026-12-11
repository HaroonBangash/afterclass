"use server";

/**
 * Project board actions (D-043). The service decides who may post, message and close;
 * form fields are untrusted input.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { idSchema, projectPostSchema } from "@afterclass/core";
import { projects } from "@afterclass/server";
import { optional, run, str, type ActionState } from "@/lib/actions";
import { requireMember } from "@/lib/session";

export async function postProjectAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = projectPostSchema.parse({
      body: str(formData, "body"),
      category: optional(formData, "category") ?? "",
      budget: optional(formData, "budget"),
    });
    const created = await projects.createProjectPost(actor, input);
    revalidatePath("/app/projects");
    redirect(`/app/projects/${created.id}${created.status === "pending" ? "?held=1" : "?posted=1"}`);
  });
}

export async function messagePosterAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const { conversationId } = await projects.messageProjectPoster(actor, idSchema.parse(str(formData, "postId")));
  redirect(`/app/talent/messages/${conversationId}`);
}

export async function setProjectOpenAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const postId = idSchema.parse(str(formData, "postId"));
  await projects.setProjectPostOpen(actor, postId, str(formData, "open") === "1");
  revalidatePath(`/app/projects/${postId}`);
  redirect(`/app/projects/${postId}`);
}
