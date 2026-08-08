import { randomUUID } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { UnauthenticatedError, ForbiddenError } from "@arf-os/auth";

/**
 * CLAUDE.md section 7.5: API errors follow a problem-details shape with
 * type/title/status/detail/instance/code/traceId, plus optional
 * validation errors. Never expose secrets, model prompts, SQL, stack
 * traces, or provider credentials to clients (same section).
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  code: string;
  traceId: string;
  validationErrors?: Array<{ path: string; message: string }>;
}

export class ProblemDetailsError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly title: string,
    detail?: string,
    public readonly validationErrors?: Array<{ path: string; message: string }>,
  ) {
    super(detail ?? title);
    this.name = "ProblemDetailsError";
  }
}

export class NotFoundProblem extends ProblemDetailsError {
  constructor(resource: string, id: string) {
    super(404, "NOT_FOUND", "Resource not found", `${resource} ${id} was not found.`);
  }
}

/**
 * The single Fastify error handler every route funnels through. Known
 * typed errors (ProblemDetailsError and @arf-os/auth's boundary errors)
 * map to their documented status; anything else is a 500 with no
 * internal detail leaked to the client (the real message still goes to
 * the server log via `request.log.error`).
 */
export function toProblemDetails(request: FastifyRequest, reply: FastifyReply, error: unknown): ProblemDetails {
  const traceId = (request.headers["x-trace-id"] as string | undefined) ?? randomUUID();
  const instance = request.url;

  if (error instanceof ProblemDetailsError) {
    reply.status(error.status);
    return {
      type: `https://arf-os.dev/problems/${error.code.toLowerCase()}`,
      title: error.title,
      status: error.status,
      detail: error.message,
      instance,
      code: error.code,
      traceId,
      ...(error.validationErrors ? { validationErrors: error.validationErrors } : {}),
    };
  }

  if (error instanceof UnauthenticatedError) {
    reply.status(401);
    return {
      type: "https://arf-os.dev/problems/unauthenticated",
      title: "Authentication required",
      status: 401,
      detail: error.message,
      instance,
      code: "UNAUTHENTICATED",
      traceId,
    };
  }

  if (error instanceof ForbiddenError) {
    reply.status(403);
    return {
      type: "https://arf-os.dev/problems/forbidden",
      title: "Not authorised",
      status: 403,
      detail: error.message,
      instance,
      code: "FORBIDDEN",
      traceId,
    };
  }

  // Routes call `Schema.parse(request.body)` directly (CLAUDE.md section
  // 17.1's thin-handler pattern) rather than wrapping every call site in
  // its own try/catch -- this is the one place that maps the resulting
  // ZodError onto section 7.5's problem-details shape instead of letting
  // it fall through to a bare, misleading 500.
  if (error instanceof ZodError) {
    reply.status(400);
    return {
      type: "https://arf-os.dev/problems/invalid_request",
      title: "Invalid request body",
      status: 400,
      detail: "The request body did not match the expected schema.",
      instance,
      code: "INVALID_REQUEST",
      traceId,
      validationErrors: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    };
  }

  request.log.error({ err: error, traceId }, "unhandled error");
  reply.status(500);
  return {
    type: "https://arf-os.dev/problems/internal",
    title: "Internal server error",
    status: 500,
    instance,
    code: "INTERNAL",
    traceId,
  };
}
