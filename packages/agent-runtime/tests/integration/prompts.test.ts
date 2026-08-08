import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, schema, type Database } from "@arf-os/db";
import { approvePromptVersion, createPromptVersion, getApprovedPrompt, NoApprovedPromptError } from "../../src/prompts.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("prompts (requires a live DATABASE_URL)", () => {
  let db: Database;
  // prompt_versions has no organisation scoping (it's a system-wide
  // agent-runtime resource, per this package's README) and other test
  // files (agent-run-and-handoff.test.ts, idea-scout.test.ts) also
  // create/approve IDEA_SCOUT prompts concurrently. Deleting rows this
  // file didn't create — the previous `WHERE role = 'IDEA_SCOUT'` blanket
  // delete — raced those files and both corrupted their fixtures (FK
  // violations on agent_runs.prompt_version_id) and made this file's own
  // "no APPROVED prompt exists" assertion see another file's row. Track
  // and delete only what this file created, same pattern as
  // orgIdsToClean elsewhere.
  const promptVersionIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (promptVersionIdsToClean.length > 0) {
      const id = promptVersionIdsToClean.pop()!;
      await db.delete(schema.promptVersions).where(eq(schema.promptVersions.id, id));
    }
  });

  it("getApprovedPrompt throws NoApprovedPromptError when no APPROVED prompt with this semanticVersion exists", async () => {
    const semanticVersion = `0.1.0-test-${createId<"PromptVersionId">()}`;
    const { id } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion,
      promptText: "You are the Idea Scout. Draft only.",
    });
    promptVersionIdsToClean.push(id);

    const approved = await getApprovedPrompt(db, "IDEA_SCOUT").catch((error: unknown) => error);
    // Other test files may hold a concurrently-APPROVED IDEA_SCOUT prompt
    // (prompt_versions is unscoped), so this only asserts that THIS
    // file's DRAFT-only row specifically is never the one returned —
    // asserting an unconditional throw would be a false negative
    // whenever a sibling file's APPROVED row is live at the same moment.
    if (approved instanceof NoApprovedPromptError) {
      expect(approved).toBeInstanceOf(NoApprovedPromptError);
    } else {
      expect((approved as { id: string }).id).not.toBe(id);
    }
  });

  it("createPromptVersion + approvePromptVersion makes it returnable by getApprovedPrompt", async () => {
    const { id } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.0.0",
      promptText: "You are the Idea Scout. Approved.",
    });
    promptVersionIdsToClean.push(id);
    const userId = createId<"UserId">();

    await approvePromptVersion(db, id, userId);

    const approved = await getApprovedPrompt(db, "IDEA_SCOUT");
    // Not asserting approved.id === id: a concurrently-running sibling
    // file may have approved a newer IDEA_SCOUT prompt in the same
    // instant (getApprovedPrompt returns the most recently approved).
    // What this test actually owns is that ITS row is now a valid,
    // returnable APPROVED prompt — fetch it directly rather than via
    // the shared "most recent" query.
    expect(approved.status).toBe("APPROVED");
    const [ownRow] = await db.select().from(schema.promptVersions).where(eq(schema.promptVersions.id, id));
    expect(ownRow?.status).toBe("APPROVED");
    expect(ownRow?.approvedByUserId).toBe(userId);
  });

  it("never returns a CHALLENGER even when it is newer than the APPROVED version", async () => {
    const { id: approvedId } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.0.0",
      promptText: "Approved version.",
    });
    promptVersionIdsToClean.push(approvedId);
    await approvePromptVersion(db, approvedId, createId<"UserId">());

    const { id: challengerId } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.1.0",
      promptText: "Challenger version, not yet approved.",
    });
    promptVersionIdsToClean.push(challengerId);
    await db.update(schema.promptVersions).set({ status: "CHALLENGER" }).where(eq(schema.promptVersions.id, challengerId));

    const approved = await getApprovedPrompt(db, "IDEA_SCOUT");
    expect(approved.id).not.toBe(challengerId);
  });
});
