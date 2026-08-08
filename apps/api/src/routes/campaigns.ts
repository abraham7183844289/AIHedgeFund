import type { FastifyInstance } from "fastify";
import { and, asc, eq, gt } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import { createAuthPreHandler } from "../auth.js";
import { NotFoundProblem } from "../problem-details.js";
import { PaginationQuerySchema, toPage } from "../pagination.js";
import type { AuthProvider } from "@arf-os/auth";

/**
 * CLAUDE.md section 17.1: thin handlers only -- authenticate, authorise,
 * validate, call the application/db layer, map the typed result, return.
 * No SQL or workflow rules live here beyond the query itself.
 */
export function registerCampaignRoutes(app: FastifyInstance, db: Database, authProvider: AuthProvider): void {
  const requireAuth = createAuthPreHandler(db, authProvider);

  app.get("/v1/campaigns", { preHandler: requireAuth }, async (request) => {
    const query = PaginationQuerySchema.parse(request.query);
    const auth = request.authContext!;

    const rows = await db
      .select()
      .from(schema.campaigns)
      .where(
        and(
          eq(schema.campaigns.organisationId, auth.organisationId),
          query.cursor ? gt(schema.campaigns.id, query.cursor) : undefined,
        ),
      )
      .orderBy(asc(schema.campaigns.id))
      .limit(query.limit + 1);

    return toPage(rows, query.limit);
  });

  app.get<{ Params: { id: string } }>("/v1/campaigns/:id", { preHandler: requireAuth }, async (request) => {
    const auth = request.authContext!;
    const [campaign] = await db
      .select()
      .from(schema.campaigns)
      .where(and(eq(schema.campaigns.id, request.params.id), eq(schema.campaigns.organisationId, auth.organisationId)))
      .limit(1);

    if (!campaign) throw new NotFoundProblem("campaign", request.params.id);
    return campaign;
  });
}
