import { eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { reportUploads } from "@arf-os/db";
import type { ParseResult } from "./types.js";

/**
 * CLAUDE.md section 15.1: "Preserve raw upload, store derived parse
 * outputs separately." report_uploads (packages/db, Phase 2) already
 * stores the raw upload's identity (checksum/objectKey/fileType) at
 * upload time -- a separate, earlier step this package doesn't own
 * (presigned uploads are an apps/api concern, a later phase). This
 * function only updates the row's parse outcome: PENDING -> PARSED or
 * REJECTED, plus the warnings collected along the way.
 *
 * It deliberately does not persist the parsed trades/metrics themselves
 * anywhere -- that's "derived parse output," which per section 15.1
 * belongs in object storage as its own artefact, and reconstructing a
 * relational trade ledger from it is CLAUDE.md section 27 item 10's job
 * ("Independent trades/equity/metrics"), not this phase's. The caller
 * receives the full ParseResult and is responsible for handing it to
 * whatever writes that artefact.
 */
export async function recordParseResult(db: Database, reportUploadId: string, result: ParseResult<unknown>): Promise<void> {
  await db
    .update(reportUploads)
    .set({
      parseStatus: result.status,
      parseWarnings: result.warnings.map((w) => `${w.code}: ${w.message}`),
      updatedAt: new Date(),
    })
    .where(eq(reportUploads.id, reportUploadId));
}
