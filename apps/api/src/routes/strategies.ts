import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem } from "../problem-details.js";
import { PaginationQuerySchema, toPage } from "../pagination.js";

const ListStrategiesQuerySchema = PaginationQuerySchema.extend({
  campaignId: z.string().uuid().optional(),
});

/**
 * Strategy Detail's evidence-clarity requirement (CLAUDE.md 18.1/18.2):
 * every tab this endpoint feeds must be able to tell "no data yet" apart
 * from "loading" apart from "this strategy genuinely has none of this
 * evidence" -- so absent related rows are `null`, never omitted or
 * defaulted to an empty-looking real value.
 */
export function registerStrategyRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.get("/v1/strategies", { preHandler: requireAuth }, async (request) => {
    const query = ListStrategiesQuerySchema.parse(request.query);
    const auth = request.authContext!;

    const rows = await db
      .select()
      .from(schema.strategies)
      .where(
        and(
          eq(schema.strategies.organisationId, auth.organisationId),
          query.campaignId ? eq(schema.strategies.campaignId, query.campaignId) : undefined,
          query.cursor ? gt(schema.strategies.id, query.cursor) : undefined,
        ),
      )
      .orderBy(asc(schema.strategies.id))
      .limit(query.limit + 1);

    return toPage(rows, query.limit);
  });

  app.get<{ Params: { id: string } }>("/v1/strategies/:id", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const [strategy] = await db
      .select()
      .from(schema.strategies)
      .where(and(eq(schema.strategies.id, request.params.id), eq(schema.strategies.organisationId, auth.organisationId)))
      .limit(1);
    if (!strategy) throw new NotFoundProblem("strategy", request.params.id);

    const [latestVersion] = await db
      .select()
      .from(schema.strategyVersions)
      .where(eq(schema.strategyVersions.strategyId, strategy.id))
      .orderBy(desc(schema.strategyVersions.versionNumber))
      .limit(1);

    if (!latestVersion) {
      return { strategy, latestVersion: null, sdl: null, pineRevision: null, lineage: null };
    }

    const [sdl] = await db
      .select()
      .from(schema.strategyDefinitions)
      .where(eq(schema.strategyDefinitions.strategyVersionId, latestVersion.id))
      .limit(1);

    const [pineRevision] = await db
      .select()
      .from(schema.pineRevisions)
      .where(eq(schema.pineRevisions.strategyVersionId, latestVersion.id))
      .orderBy(desc(schema.pineRevisions.pineVersion))
      .limit(1);

    const [lineage] = await db
      .select()
      .from(schema.strategyLineage)
      .where(eq(schema.strategyLineage.strategyVersionId, latestVersion.id))
      .limit(1);

    return {
      strategy,
      latestVersion,
      sdl: sdl ?? null,
      pineRevision: pineRevision ?? null,
      lineage: lineage ?? null,
    };
  });
}
