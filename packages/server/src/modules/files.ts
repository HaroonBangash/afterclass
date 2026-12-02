/**
 * Private file storage (MSG-02, NFR-01).
 *
 * The pipeline, in order. A file is only ever served after the last step succeeds:
 *
 *   1. Limits        size cap, upload rate limit, tenant check.
 *   2. Structure     type allow-list checked against the file's leading bytes and extension;
 *                    executables, scripts, macro-enabled documents and PDFs with embedded actions
 *                    are refused outright (`rejected`, nothing is stored).
 *   3. Quarantine    the bytes are written under `quarantine/` and recorded as `quarantined`.
 *   4. Malware scan  the configured scanner (see ../scanner.ts) gives a verdict:
 *                      clean     -> bytes move to `clean/`, state `clean`
 *                      infected  -> bytes are deleted, state `infected`, audited
 *                      no answer -> state `failed`; the worker retries, nothing is released
 *   5. Download      requires an authenticated, authorised request that mints a link valid for
 *                    five minutes and bound to the requesting account; authorisation is checked
 *                    again when the link is used, and only `clean` files outside quarantine are read.
 *
 * Files are never publicly addressable, on disk or in a bucket.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { forbidden, invalid, notFound } from "@afterclass/core";
import { loadConfig } from "../config";
import { hasStaffPermission, membershipOf, requireActive, requireMember, type Actor } from "../context";
import { hmacHex, randomToken, safeEqual } from "../crypto";
import { exec, maybeOne, one, q, tx } from "../db";
import { audit, rateLimit } from "../platform";
import { getScanner } from "../scanner";
import { getStorage } from "../storage";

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

/** Step 2: structural validation. Cheap, deterministic and deliberately strict. It is not a malware scan. */
function validateStructure(bytes: Buffer, mimeType: string, name: string): { clean: boolean; reason?: string } {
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

export type ScanState = "clean" | "pending" | "infected" | "failed" | "rejected";

export interface StoredFile {
  id: string;
  name: string;
  /** Only `clean` files can be attached or downloaded. */
  scanState: ScanState;
  reason?: string;
}

const MAX_SCAN_ATTEMPTS = 10;

export async function storeFile(
  actor: Actor,
  input: { name: string; mimeType: string; bytes: Buffer; purpose: FilePurpose; orgId?: string | null },
): Promise<StoredFile> {
  requireMember(actor);
  requireActive(actor);
  await rateLimit(`upload:${actor.accountId}`, 30, 3600);
  if (input.bytes.length === 0) throw invalid("The file is empty.");
  if (input.bytes.length > MAX_FILE_BYTES) throw invalid("Files can be up to 10 MB.");
  if (input.orgId && !membershipOf(actor, input.orgId)) throw notFound();

  const name = safeName(input.name);
  const structure = validateStructure(input.bytes, input.mimeType, name);
  const suffix = `${new Date().toISOString().slice(0, 7)}/${randomToken(24)}`;
  const sha256 = createHash("sha256").update(input.bytes).digest("hex");

  if (!structure.clean) {
    // Refused before storage: no bytes are kept, only the record that it was tried.
    const row = await one<{ id: string }>(
      `INSERT INTO files (owner_id, org_id, storage_key, original_name, mime_type, size_bytes, sha256, scan_state, purpose, scan_detail)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'rejected', $8, $9) RETURNING id`,
      [actor.accountId, input.orgId ?? null, `rejected/${suffix}`, name, input.mimeType, input.bytes.length, sha256, input.purpose, structure.reason ?? null],
    );
    await audit({ actor, action: "file.rejected", objectType: "file", objectId: row.id, reason: structure.reason, metadata: { purpose: input.purpose } });
    return { id: row.id, name, scanState: "rejected", reason: structure.reason };
  }

  const quarantineKey = `quarantine/${suffix}`;
  await getStorage().put(quarantineKey, input.bytes, input.mimeType);
  const row = await one<{ id: string }>(
    `INSERT INTO files (owner_id, org_id, storage_key, original_name, mime_type, size_bytes, sha256, scan_state, purpose)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'quarantined', $8) RETURNING id`,
    [actor.accountId, input.orgId ?? null, quarantineKey, name, input.mimeType, input.bytes.length, sha256, input.purpose],
  );

  // Scan straight away so the common case is immediate; if the scanner is down the worker retries.
  const state = await scanQuarantinedFile(row.id, input.bytes);
  if (state === "clean") return { id: row.id, name, scanState: "clean" };
  if (state === "infected") return { id: row.id, name, scanState: "infected", reason: "The file failed the safety check." };
  return { id: row.id, name, scanState: "failed", reason: "We could not safety-check this file just now. Please try again in a few minutes." };
}

/**
 * Step 4 for one file. Safe to call from several workers: the row is locked, and a file that
 * another worker holds is skipped. Returns the state the file is left in.
 */
export async function scanQuarantinedFile(fileId: string, knownBytes?: Buffer): Promise<"clean" | "infected" | "failed" | "skipped"> {
  return tx(async () => {
    const file = await maybeOne<{ id: string; owner_id: string; storage_key: string; mime_type: string; purpose: string }>(
      `SELECT id, owner_id, storage_key, mime_type, purpose FROM files
        WHERE id = $1 AND scan_state IN ('quarantined', 'failed') AND deleted_at IS NULL
        FOR UPDATE SKIP LOCKED`,
      [fileId],
    );
    if (!file || !file.storage_key.startsWith("quarantine/")) return "skipped";
    const storage = getStorage();
    const scanner = getScanner();
    try {
      const bytes = knownBytes ?? (await storage.get(file.storage_key));
      const result = await scanner.scan(bytes);
      if (result.verdict === "infected") {
        await storage.remove(file.storage_key);
        await exec(
          "UPDATE files SET scan_state = 'infected', scanned_at = now(), scan_engine = $2, scan_detail = $3, scan_attempts = scan_attempts + 1 WHERE id = $1",
          [file.id, scanner.name, result.signature],
        );
        await audit({
          actor: null,
          actorKind: "system",
          action: "file.infected",
          objectType: "file",
          objectId: file.id,
          reason: result.signature,
          metadata: { purpose: file.purpose, owner_id: file.owner_id, engine: scanner.name },
        });
        return "infected";
      }
      const cleanKey = `clean/${file.storage_key.slice("quarantine/".length)}`;
      await storage.move(file.storage_key, cleanKey);
      await exec(
        "UPDATE files SET scan_state = 'clean', storage_key = $2, scanned_at = now(), scan_engine = $3, scan_detail = NULL, scan_attempts = scan_attempts + 1 WHERE id = $1",
        [file.id, cleanKey, scanner.name],
      );
      return "clean";
    } catch (error) {
      // No verdict is not a pass. The file stays where it is and is not served.
      await exec("UPDATE files SET scan_state = 'failed', scan_detail = $2, scan_attempts = scan_attempts + 1 WHERE id = $1", [
        file.id,
        (error as Error).message.slice(0, 300),
      ]);
      return "failed";
    }
  });
}

/** Worker job: retry files still waiting for a verdict. */
export async function scanPendingFiles(limit = 20, minAgeSeconds = 20): Promise<{ clean: number; infected: number; failed: number }> {
  const pending = await q<{ id: string }>(
    `SELECT id FROM files
      WHERE scan_state IN ('quarantined', 'failed') AND deleted_at IS NULL AND scan_attempts < $2
        AND created_at <= now() - make_interval(secs => $3)
      ORDER BY created_at LIMIT $1`,
    [limit, MAX_SCAN_ATTEMPTS, minAgeSeconds],
  );
  const tally = { clean: 0, infected: 0, failed: 0 };
  for (const file of pending) {
    const state = await scanQuarantinedFile(file.id);
    if (state !== "skipped") tally[state] += 1;
  }
  return tally;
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

/** A key used only for download links, derived from the master key so the two are never interchangeable. */
function linkKey(): string {
  return hmacHex(loadConfig().encryptionKey, "afterclass:file-download-link:v1");
}

function linkSignature(fileId: string, accountId: string, expires: number): string {
  return hmacHex(linkKey(), `file:${fileId}:${accountId}:${expires}`);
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
  // Belt and braces: whatever the row says, bytes in quarantine are never read out to a user.
  if (file.storage_key.startsWith("quarantine/") || file.storage_key.startsWith("rejected/")) throw notFound();
  const bytes = await getStorage().get(file.storage_key);
  return { bytes, name: file.original_name, mimeType: file.mime_type };
}

export async function deleteOwnFile(actor: Actor, fileId: string): Promise<void> {
  const file = await maybeOne<{ storage_key: string }>(
    "UPDATE files SET deleted_at = now() WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL RETURNING storage_key",
    [fileId, actor.accountId],
  );
  if (!file) throw notFound();
  await getStorage().remove(file.storage_key);
  await exec("DELETE FROM message_attachments WHERE file_id = $1", [fileId]);
}
