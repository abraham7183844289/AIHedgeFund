import type { FastifyRequest } from "fastify";
import type { AuthProvider } from "@arf-os/auth";
import { requireOrganisationMembership, UnauthenticatedError } from "@arf-os/auth";
import type { Database } from "@arf-os/db";
import type { AuthContext } from "@arf-os/auth";
import { OrganisationIdSchema } from "@arf-os/contracts";
import { ProblemDetailsError } from "./problem-details.js";

declare module "fastify" {
  interface FastifyRequest {
    authContext?: AuthContext;
  }
}

/**
 * CLAUDE.md section 17.1's thin-handler flow, step 1-2 (authenticate,
 * authorise), factored into one reusable preHandler rather than
 * repeated per route. Requires `Authorization: Bearer <token>` and
 * `X-Organisation-Id: <uuid>` -- CLAUDE.md section 19: "never trust a
 * client-supplied organisation ID without membership checks," so the
 * header is only ever used as the ID to check membership against, never
 * as authority by itself.
 */
export function createAuthPreHandler(db: Database, provider: AuthProvider) {
  return async function requireAuth(request: FastifyRequest): Promise<void> {
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) {
      throw new UnauthenticatedError("Missing Authorization: Bearer <token> header.");
    }
    const token = authorization.slice("Bearer ".length);
    const identity = await provider.verifySessionToken(token);

    const organisationIdHeader = request.headers["x-organisation-id"];
    const parsedOrgId = OrganisationIdSchema.safeParse(organisationIdHeader);
    if (!parsedOrgId.success) {
      throw new ProblemDetailsError(400, "MISSING_ORGANISATION_ID", "Missing organisation", "X-Organisation-Id header must be a valid UUID.");
    }

    request.authContext = await requireOrganisationMembership(db, identity.clerkUserId, parsedOrgId.data);
  };
}
