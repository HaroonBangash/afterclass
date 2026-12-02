"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eventSchema, idSchema, studyGroupSchema } from "@afterclass/core";
import { community } from "@afterclass/server";
import { int, optional, run, str, type ActionState } from "@/lib/actions";
import { requireMember } from "@/lib/session";

export async function createStudyGroupAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = studyGroupSchema.parse({
      name: str(formData, "name"),
      description: str(formData, "description"),
      subjectSlug: optional(formData, "subjectSlug"),
      capacity: int(formData, "capacity") || 12,
      meetingNote: optional(formData, "meetingNote"),
    });
    const { slug } = await community.createStudyGroup(actor, input);
    revalidatePath("/app", "layout");
    redirect(`/app/community/g/${slug}?created=1`);
  });
}

export async function closeStudyGroupAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await community.closeStudyGroup(actor, str(formData, "slug"));
  revalidatePath("/app", "layout");
  redirect("/app/community/groups");
}

/** A local date and time in the member's time zone → an absolute instant. */
function zonedToIso(local: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return "";
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(asUtc));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(asUtc - (shown - asUtc)).toISOString();
}

export async function createEventAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = eventSchema.parse({
      title: str(formData, "title"),
      description: str(formData, "description"),
      startsAt: zonedToIso(str(formData, "startsAtLocal"), actor.timezone),
      durationMinutes: int(formData, "durationMinutes") || 45,
      capacity: int(formData, "capacity") || 50,
      meetingUrl: optional(formData, "meetingUrl"),
    });
    await community.createEvent(actor, str(formData, "groupSlug"), input);
    revalidatePath("/app", "layout");
    return { ok: true, message: "Session scheduled. Members of the community can now say they are coming." };
  });
}

export async function cancelEventAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await community.cancelEvent(actor, idSchema.parse(str(formData, "eventId")));
  revalidatePath("/app", "layout");
}
