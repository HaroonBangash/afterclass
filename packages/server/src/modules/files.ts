/**
 * Private file storage (MSG-02, NFR-01).
 *
 *  - Files are never publicly addressable. Bytes live under STORAGE_DIR, keyed by a random name.
 *  - Type is validated against an allow-list AND the file's leading bytes, size is capped,
 *    and a content check rejects executables, scripts, macro-enabled documents and the
 *    standard anti-virus test file. Anything that fails is stored as `rejected` and never served.
 *  - Downloads require an authenticated, authorised request that then mints a link valid for
 *    five minutes, bound to the requesting account.
 *
 * The content check is a structural validator, not an anti-virus engine. Connecting a real
 * scanner (for example ClamAV) is a production launch requirement — see docs/DEPLOYMENT_GUIDE.md.
 * The storage adapter is local disk; an S3-compatible private bucket is the documented production target.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { forbidden, invalid, notFound } from "@afterclass/core";
import { loadConfig } from "../config";
import { hasStaffPermission, membershipOf, requireActive, requireMember, type Actor } from "../context";
import { hmacHex, randomToken, safeEqual } from "../crypto";
import { exec, maybeOne, one } from "../db";
import { audit, rateLimit } from "../platform";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const ALLOWED: Record<string, { extensions: string[]; magic: Array<number[]> }> = {
  "application/pdf": { extensions: [".pdf"], magic: [[0x25, 0x50, 0x44, 0x46]] },
  "image/png": { extensions: [".png"], magic: [[0x89, 0x50, 0x4e, 0x47]] },
  "image/jpeg": { extensions: [".jpg", ".jpeg"], magic: [[0xff, 0xd8, 0xff]] },
  "text/plain": { extensions: [".txt", ".csv", ".md"], magic: [] },
  // Modern Office documents are zip containers; macro-enabled variants are refused by extension.
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { extensions: [".docx"], magic: [[0x50, 0x4b, 0x03, 0x04]] },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { extensions: [".xlsx"], magic: [[0x50, 0x4b, 0x03, 0x04]] },
};

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export type FilePurpose = "verification_evidence" | "message_attachment" | "request_attachment";

function scan(bytes: Buffer, mimeType: string, name: string): { clean: boolean; reason?: string } {
  const rule = ALLOWED[mimeType];
  if (!rule) return { clean: false, reason: "This file type is not accepted." };
  const extension = path.extname(name).toLowerCase();
  if (!rule.extensions.includes(extension)) return { clean: false, reason: "The file extension does not match its type." };
  if (rule.magic.length > 0 && !rule.magic.some((magic) => magic.every((byte, index) => bytes[index] === byte))) {
    return { clean: false, reason: "The file content does not match its type." };
  }
  if (bytes.subarray(0, 2).toString("latin1") === "MZ" || bytes.subarray(0, 4).toString("latin1") === "\u007fELF") {
    return { clean: false, reason: "Executable files are not accepted." };
  }
  const head = bytes.subarray(0, Math.min(bytes.length, 4096)).toString("latin1");
  if (head.includes(EICAR)) return { clean: false, reason: "The file failed the safety check." };
  if (mimeType === "text/plain") {
    if (bytes.includes(0)) return { clean: false, reason: "Text files must not contain binary data." };
    if (/<script\b|<\?php|#!\s*\/(usr\/)?bin\//i.test(head)) return { clean: false, reason: "Scripts are not accepted." };
  }
  if (mimeType === "application/pdf" && /\/(JavaScript|JS|Launch|OpenAction)\b/.test(bytes.toString("latin1"))) {
    return { clean: false, reason: "PDFs with embedded actions or scripts are not accepted." };
  }
  if (mimeType.includes("officedocument") && bytes.includes(Buffer.from("vbaProject.bin"))) {
    return { clean: false, reason: "Documents containing macros are not accepted." };
  }
  return { clean: true };
}

function safeName(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  return base.length > 0 ? base : "file";
}

export async function storeFile(
  actor: Actor,
  input: { name: string; mimeType: string; bytes: Buffer; purpose: FilePurpose; orgId?: string | null },
): Promise<{ id: string; name: string; scanState: "clean" | "rejected"; reason?: string }> {
  requireMember(actor);
  requireActive(actor);
  await rateLimit(`upload:${actor.accountId}`, 30, 3600);
  if (input.bytes.length === 0) throw invalid("The file is empty.");
  if (input.bytes.length > MAX_FILE_BYTES) throw invalid("Files can be up to 10 MB.");
  if (input.orgId && !membershipOf(actor, input.orgId)) throw notFound();

  const name = safeName(input.name);
  const result = scan(input.bytes, input.mimeType, name);
  const storageKey = `${new Date().toISOString().slice(0, 7)}/${randomToken(24)}`;
  if (result.clean) {
    const target = path.resolve(loadConfig().storageDir, storageKey);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, input.bytes, { flag: "wx" });
  }
  const row = await one<{ id: string }>(
    `INSERT INTO files (owner_id, org_id, storage_key, original_name, mime_type, size_bytes, sha256, scan_state, purpose)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      actor.accountId,
      input.orgId ?? null,
      storageKey,
      name,
      input.mimeType,
      input.bytes.length,
      createHash("sha256").update(input.bytes).digest("hex"),
      result.clean ? "clean" : "rejected",
      input.purpose,
    ],
  );
  if (!result.clean) {
    await audit({ actor, action: "file.rejected", objectType: "file", objectId: row.id, reason: result.reason, metadata: { purpose: input.purpose } });
    return { id: row.id, name, scanState: "rejected", reason: result.reason };
  }
  return { id: row.id, name, scanState: "clean" };
}

interface FileRow {
  id: string;
  owner_id: string;
  storage_key: string;
  original_name: string;
  mime_type: string;
  scan_state: string;
  purpose: FilePurpose;
}

/** Who may read a file depends on what it is attached to, never on knowing its id. */
async function assertCanRead(actor: Actor, file: FileRow): Promise<void> {
  if (file.scan_state !== "clean") throw notFound();
  if (file.owner_id === actor.accountId) return;
  if (file.purpose === "verification_evidence") {
    // Identity and qualification evidence: verification staff only. Never buyers.
    if (hasStaffPermission(actor, "verification.review")) return;
    throw notFound();
  }
  if (file.purpose === "message_attachment") {
    const visible = await maybeOne<{ org_id: string | null; talent_id: string; member: boolean }>(
      `SELECT c.org_id, p.talent_id,
              EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.account_id = $2 AND cm.revoked_at IS NULL) AS member
         FROM message_attachments ma JOIN messages m ON m.id = ma.message_id
         JOIN conversations c ON c.id = m.conversation_id JOIN proposals p ON p.id = c.proposal_id
        WHERE ma.file_id = $1 AND m.removed_at IS NULL LIMIT 1`,
      [file.id, actor.accountId],
    );
    if (!visible) throw notFound();
    if (visible.talent_id === actor.accountId) return;
    if (visible.org_id) {
      const membership = membershipOf(actor, visible.org_id);
      if (membership && ["owner", "coordinator"].includes(membership.role)) return;
      throw notFound();
    }
    if (visible.member) return;
  }
  throw notFound();
}

const LINK_TTL_SECONDS = 300;

function linkSignature(fileId: string, accountId: string, expires: number): string {
  return hmacHex(loadConfig().encryptionKey, `file:${fileId}:${accountId}:${expires}`);
}

/** Mints a five-minute link bound to this account. The link alone is useless to anyone else. */
export async function createDownloadLink(actor: Actor, fileId: string): Promise<{ url: string; expiresAt: string }> {
  const file = await maybeOne<FileRow>(
    "SELECT id, owner_id, storage_key, original_name, mime_type, scan_state, purpose FROM files WHERE id = $1 AND deleted_at IS NULL",
    [fileId],
  );
  if (!file) throw notFound();
  await assertCanRead(actor, file);
  const expires = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS;
  if (file.purpose === "verification_evidence" && file.owner_id !== actor.accountId) {
    await audit({ actor, action: "file.evidence_accessed", objectType: "file", objectId: file.id });
  }
  return {
    url: `/api/v1/files/${file.id}/content?exp=${expires}&sig=${linkSignature(file.id, actor.accountId, expires)}`,
    expiresAt: new Date(expires * 1000).toISOString(),
  };
}

export async function readFileContent(
  actor: Actor,
  fileId: string,
  expires: number,
  signature: string,
): Promise<{ bytes: Buffer; name: string; mimeType: string }> {
  if (!Number.isInteger(expires) || expires < Math.floor(Date.now() / 1000)) throw forbidden("This download link has expired.");
  if (!safeEqual(linkSignature(fileId, actor.accountId, expires), signature)) throw notFound();
  const file = await maybeOne<FileRow>(
    "SELECT id, owner_id, storage_key, original_name, mime_type, scan_state, purpose FROM files WHERE id = $1 AND deleted_at IS NULL",
    [fileId],
  );
  if (!file) throw notFound();
  // Authorisation is checked again at read time: access can be revoked between minting and use.
  await assertCanRead(actor, file);
  const bytes = await readFile(path.resolve(loadConfig().storageDir, file.storage_key));
  return { bytes, name: file.original_name, mimeType: file.mime_type };
}

export async function deleteOwnFile(actor: Actor, fileId: string): Promise<void> {
  const file = await maybeOne<{ storage_key: string }>(
    "UPDATE files SET deleted_at = now() WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL RETURNING storage_key",
    [fileId, actor.accountId],
  );
  if (!file) throw notFound();
  await unlink(path.resolve(loadConfig().storageDir, file.storage_key)).catch(() => undefined);
  await exec("DELETE FROM message_attachments WHERE file_id = $1", [fileId]);
}
