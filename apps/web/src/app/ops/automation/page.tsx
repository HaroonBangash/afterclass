import type { Metadata } from "next";
import { automation } from "@afterclass/server";
import { RevealKey } from "@/components/ops/client";
import { CheckGroup, FilterLinks, Panel, ReasonAction, StatePill, hrefWith, type SearchParams } from "@/components/ops/ui";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { DataTable, Notice, PageHeader, Stat, StatusPill } from "@/components/ui/primitives";
import { dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { createAutomationKeyAction, replayOutboxAction, revokeAutomationKeyAction } from "../actions";

export const metadata: Metadata = { title: "Automation" };

const SCOPE_DETAIL: Record<string, string> = {
  "metrics:read": "Weekly scorecard (aggregates only).",
  "queues:read": "Queue depths and oldest item age.",
  "reminders:read": "Sessions starting soon (identifiers only).",
  "community:read": "Per-community activity counts.",
  "partners:read": "Partner engagement by organisation id.",
  "retention:read": "Contact details of buyers who opted in to marketing. Carries personal data.",
  "events:read": "Fetch a domain event envelope by id.",
  "errors:write": "Lets a workflow report its own failure.",
};

const VIEWS = [
  { value: "pending", label: "Waiting" },
  { value: "dead", label: "Dead-lettered" },
  { value: "delivered", label: "Delivered" },
];

function age(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 90) return `${seconds}s`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} min`;
  if (seconds < 172_800) return `${Math.round(seconds / 3600)} h`;
  return `${Math.round(seconds / 86_400)} days`;
}

export default async function AutomationPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("automation.manage");
  const requested = param((await searchParams).view);
  const view = (VIEWS.some((v) => v.value === requested) ? requested! : "pending") as "pending" | "dead" | "delivered";
  const [status, events, keys, errors] = await Promise.all([
    automation.getOutboxStatus(actor),
    automation.listOutbox(actor, { state: view }),
    automation.listAutomationKeys(actor),
    automation.listAutomationErrors(actor),
  ]);

  return (
    <>
      <PageHeader
        title="Automation"
        lede="Domain events leave through a signed outbox to one approved webhook (n8n). Automation reads aggregates with scoped keys; it cannot change money, permissions, moderation or verification."
      />
      {!status.webhookConfigured ? (
        <Notice tone="warning" title="No automation webhook is configured" className="mb-5">
          Events are queuing safely in the outbox and will be delivered once <code>AUTOMATION_WEBHOOK_URL</code> is set and the worker is running.
        </Notice>
      ) : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Events waiting" value={status.pending} />
        <Stat label="Oldest waiting" value={age(status.oldestPendingSeconds)} />
        <Stat label="Delivered in 24 hours" value={status.deliveredLast24h} />
        <Stat label="Dead-lettered" value={status.deadLettered} tone={status.deadLettered > 0 ? "peach" : undefined} hint="Delivery gave up after 8 attempts" />
      </div>

      <section aria-labelledby="outbox" className="mb-8">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <h2 id="outbox" className="text-xl font-bold">
            Outbox
          </h2>
          <FilterLinks label="Show" current={view} options={VIEWS.map((v) => ({ ...v, href: hrefWith("/ops/automation", {}, { view: v.value === "pending" ? undefined : v.value }) }))} />
        </div>
        {events.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong bg-white p-6 text-center text-muted-ink">No events in this view.</p>
        ) : (
          <DataTable caption="Outbox events" columns={[{ label: "Event" }, { label: "About" }, { label: "Occurred" }, { label: "Attempts", align: "right" }, { label: "State" }, { label: "" }]}>
            {events.map((event) => (
              <tr key={event.id}>
                <td>
                  <code className="font-semibold">{event.event_type}</code>
                  <span className="block break-all text-xs text-muted-ink">{event.id}</span>
                </td>
                <td>{event.aggregate_type}</td>
                <td className="whitespace-nowrap">{dateTime(event.occurred_at)}</td>
                <td className="text-right tabular-nums">{event.attempts}</td>
                <td>
                  {event.dead_letter_at ? <StatePill state="dead" label="Dead-lettered" /> : event.delivered_at ? <StatePill state="delivered" /> : <StatePill state="pending" label="Waiting" />}
                  {event.last_error ? <span className="mt-1 block max-w-xs break-words text-xs text-danger-ink">{event.last_error}</span> : null}
                </td>
                <td>
                  <ReasonAction
                    label="Replay"
                    title="Deliver this event again"
                    description="Consumers de-duplicate on the event id, so a replay is safe. It is recorded in the audit log."
                    action={replayOutboxAction}
                    hidden={{ id: event.id }}
                  />
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Automation keys">
          {keys.length === 0 ? (
            <p className="text-muted-ink">No keys have been created.</p>
          ) : (
            <ul className="divide-y divide-line">
              {keys.map((key) => (
                <li key={key.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-bold">
                      {key.name} <code className="ml-1 text-sm font-normal text-muted-ink">{key.key_prefix}…</code>
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {key.scopes.map((scope) => (
                        <StatusPill key={scope} tone={scope === "retention:read" ? "warning" : "neutral"}>
                          {scope}
                        </StatusPill>
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-muted-ink">
                      Created {dateTime(key.created_at)} · last used {key.last_used_at ? dateTime(key.last_used_at) : "never"}
                    </p>
                  </div>
                  {key.revoked_at ? (
                    <StatePill state="removed" label="Revoked" />
                  ) : (
                    <ActionForm action={revokeAutomationKeyAction}>
                      <input type="hidden" name="id" value={key.id} />
                      <SubmitButton variant="danger" size="sm" pendingLabel="Revoking…">
                        Revoke
                      </SubmitButton>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Create a key">
          <ActionForm action={createAutomationKeyAction} className="space-y-4">
            <RevealKey />
            <Field name="name" label="Name" required hint="What uses it, for example “n8n weekly report”." autoComplete="off" />
            <CheckGroup
              legend="Scopes"
              name="scopes"
              hint="Grant only what the workflow needs."
              options={automation.AUTOMATION_SCOPES.map((scope) => ({ value: scope, label: scope, detail: SCOPE_DETAIL[scope] }))}
            />
            <SubmitButton pendingLabel="Creating…">Create key</SubmitButton>
          </ActionForm>
        </Panel>
      </div>

      <Panel title="Errors reported by workflows" className="mt-5">
        {errors.length === 0 ? (
          <p className="text-muted-ink">No workflow has reported a failure.</p>
        ) : (
          <ul className="divide-y divide-line">
            {errors.map((error) => (
              <li key={error.id} className="py-2.5">
                <p className="font-semibold">{String(error.metadata.workflow ?? "Unnamed workflow")}</p>
                <p className="break-words text-[0.9375rem]">{error.reason}</p>
                <p className="text-sm text-muted-ink">{dateTime(error.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
