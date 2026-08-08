import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, schema, type Database } from "@arf-os/db";
import { approvePromptVersion, createPromptVersion, getApprovedPrompt, NoApprovedPromptError } from "../../src/prompts.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("prompts (requires a live DATABASE_URL)", () => {
  let db: Database;

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    await db.delete(schema.promptVersions).where(eq(schema.promptVersions.role, "IDEA_SCOUT"));
  });

  it("getApprovedPrompt throws NoApprovedPromptError when only a DRAFT exists", async () => {
    await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "0.1.0",
      promptText: "You are the Idea Scout. Draft only.",
    });

    await expect(getApprovedPrompt(db, "IDEA_SCOUT")).rejects.toBeInstanceOf(NoApprovedPromptError);
  });

  it("createPromptVersion + approvePromptVersion makes it returnable by getApprovedPrompt", async () => {
    const { id } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.0.0",
      promptText: "You are the Idea Scout. Approved.",
    });
    const userId = createId<"UserId">();

    await approvePromptVersion(db, id, userId);

    const approved = await getApprovedPrompt(db, "IDEA_SCOUT");
    expect(approved.id).toBe(id);
    expect(approved.status).toBe("APPROVED");
    expect(approved.approvedByUserId).toBe(userId);
  });

  it("never returns a CHALLENGER even when it is newer than the APPROVED version", async () => {
    const { id: approvedId } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.0.0",
      promptText: "Approved version.",
    });
    await approvePromptVersion(db, approvedId, createId<"UserId">());

    const { id: challengerId } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.1.0",
      promptText: "Challenger version, not yet approved.",
    });
    await db.update(schema.promptVersions).set({ status: "CHALLENGER" }).where(eq(schema.promptVersions.id, challengerId));

    const approved = await getApprovedPrompt(db, "IDEA_SCOUT");
    expect(approved.id).toBe(approvedId);
  });
});
