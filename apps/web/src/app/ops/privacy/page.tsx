import type { Metadata } from "next";
import Link from "next/link";
import { staffCan } from "@afterclass/core";
import { admin } from "@afterclass/server";
import { StatePill } from "@/components/ops/ui";
import { DataTable, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Privacy requests" };

export default async function PrivacyPage() {
  const actor = await requireStaff("users.privacy");
  const requests = await admin.listDeletionRequests(actor);
  const canViewAccounts = staffCan(actor.staffRoles, "users.view");

  return (
    <>
      <PageHeader title="Privacy requests" lede="Account deletions members have asked for. Completed ones are erased at the time of the request; blocked ones need a person to help." />
      <Notice tone="info" className="mb-5" title="How deletion works">
        A member deletes their own account from their settings. Profile, contact details, preferences and sessions are erased immediately; bookings, invoices, ledger entries and audit events are kept without identifying details. Deletion is refused while a booking, case or unpaid earning still depends on the account — those appear here as blocked.
      </Notice>
      {requests.length === 0 ? (
        <EmptyState title="No deletion requests yet" mark="✓" />
      ) : (
        <DataTable caption="Account deletion requests" columns={[{ label: "Requested" }, { label: "Account" }, { label: "Status" }, { label: "Member's reason" }, { label: "What was kept, or why it was blocked" }]}>
          {requests.map((request) => (
            <tr key={request.id}>
              <td className="whitespace-nowrap">{dateTime(request.requested_at)}</td>
              <td>
                {canViewAccounts && request.status === "blocked" ? (
                  <Link href={`/ops/people/${request.account_id}`} className="link break-all text-sm">
                    {request.account_id}
                  </Link>
                ) : (
                  <span className="break-all text-sm">{request.account_id}</span>
                )}
              </td>
              <td>
                <StatePill state={request.status} />
              </td>
              <td className="max-w-xs break-words">{request.reason ?? "—"}</td>
              <td className="max-w-md break-words text-[0.9375rem]">{request.retention_note ?? "—"}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
