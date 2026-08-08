import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, schema, type Database } from "@arf-os/db";
import { parseTradingViewCsv } from "../../src/parse.js";
import { recordParseResult } from "../../src/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => readFileSync(path.join(__dirname, "../fixtures", name), "utf8");
const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("recordParseResult (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
  });

  async function seedReportUpload() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "TradingView Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "TradingView Test Campaign",
      brief: "Testing report parsing",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["60"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Test Strategy" });
    const { id: strategyVersionId } = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:test-definition",
      changeReason: "initial version",
    });

    const verificationId = createId<"TradingViewVerificationId">();
    await db.insert(schema.tradingviewVerifications).values({
      id: verificationId,
      strategyVersionId,
      pineHash: "sha256:test-pine",
      symbol: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      settingsSnapshot: {},
    });

    const reportUploadId = createId<"ReportUploadId">();
    await db.insert(schema.reportUploads).values({
      id: reportUploadId,
      tradingviewVerificationId: verificationId,
      fileType: "LIST_OF_TRADES",
      checksum: "sha256:upload-checksum",
      sizeBytes: 1024,
      objectKey: `reports/${reportUploadId}.csv`,
    });

    return { reportUploadId };
  }

  it("marks a report PARSED with warnings recorded as strings", async () => {
    const { reportUploadId } = await seedReportUpload();
    const result = parseTradingViewCsv(fixture("list-of-trades-us.csv"));
    expect(result.status).toBe("PARSED");

    await recordParseResult(db, reportUploadId, result);

    const [row] = await db.select().from(schema.reportUploads).where(eq(schema.reportUploads.id, reportUploadId));
    expect(row?.parseStatus).toBe("PARSED");
    expect(row?.parseWarnings.some((w) => w.startsWith("INCOMPLETE_TRADE:"))).toBe(true);
  });

  it("marks a report REJECTED when required columns are missing", async () => {
    const { reportUploadId } = await seedReportUpload();
    const result = parseTradingViewCsv("Trade #,Type,Date/Time,Price,Contracts\n1,Entry Long,2024-01-15,100,1\n");
    expect(result.status).toBe("REJECTED");

    await recordParseResult(db, reportUploadId, result);

    const [row] = await db.select().from(schema.reportUploads).where(eq(schema.reportUploads.id, reportUploadId));
    expect(row?.parseStatus).toBe("REJECTED");
  });
});
