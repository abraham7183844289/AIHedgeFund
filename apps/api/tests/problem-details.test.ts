import { describe, expect, it, vi } from "vitest";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { UnauthenticatedError, ForbiddenError } from "@arf-os/auth";
import { NotFoundProblem, ProblemDetailsError, toProblemDetails } from "../src/problem-details.js";

function fakeRequest(headers: Record<string, string> = {}): FastifyRequest {
  return { headers, url: "/v1/campaigns/123", log: { error: vi.fn() } } as unknown as FastifyRequest;
}

function fakeReply(): FastifyReply {
  const reply = { status: vi.fn(() => reply) } as unknown as FastifyReply;
  return reply;
}

describe("toProblemDetails", () => {
  it("maps a ProblemDetailsError to its declared status and code", () => {
    const reply = fakeReply();
    const problem = toProblemDetails(fakeRequest(), reply, new NotFoundProblem("campaign", "abc"));
    expect(reply.status).toHaveBeenCalledWith(404);
    expect(problem.code).toBe("NOT_FOUND");
    expect(problem.status).toBe(404);
    expect(problem.detail).toContain("campaign abc");
  });

  it("maps UnauthenticatedError to 401", () => {
    const reply = fakeReply();
    const problem = toProblemDetails(fakeRequest(), reply, new UnauthenticatedError("no token"));
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(problem.code).toBe("UNAUTHENTICATED");
  });

  it("maps ForbiddenError to 403", () => {
    const reply = fakeReply();
    const problem = toProblemDetails(fakeRequest(), reply, new ForbiddenError());
    expect(reply.status).toHaveBeenCalledWith(403);
    expect(problem.code).toBe("FORBIDDEN");
  });

  it("maps an unknown error to 500 without leaking its message", () => {
    const reply = fakeReply();
    const problem = toProblemDetails(fakeRequest(), reply, new Error("leaked internal SQL detail"));
    expect(reply.status).toHaveBeenCalledWith(500);
    expect(problem.code).toBe("INTERNAL");
    expect(JSON.stringify(problem)).not.toContain("leaked internal SQL detail");
  });

  it("uses an incoming X-Trace-Id header when present, otherwise generates one", () => {
    const reply = fakeReply();
    const withHeader = toProblemDetails(fakeRequest({ "x-trace-id": "trace-abc" }), reply, new NotFoundProblem("x", "y"));
    expect(withHeader.traceId).toBe("trace-abc");

    const withoutHeader = toProblemDetails(fakeRequest(), fakeReply(), new NotFoundProblem("x", "y"));
    expect(withoutHeader.traceId).toBeTruthy();
  });

  it("maps a ZodError (from a route's Schema.parse(request.body)) to 400 with validationErrors, not a bare 500", () => {
    const reply = fakeReply();
    const schema = z.object({ strategyVersionIds: z.array(z.string()).min(2) });
    const zodError = schema.safeParse({ strategyVersionIds: ["only-one"] }).error!;
    const problem = toProblemDetails(fakeRequest(), reply, zodError);
    expect(reply.status).toHaveBeenCalledWith(400);
    expect(problem.code).toBe("INVALID_REQUEST");
    expect(problem.status).toBe(400);
    expect(problem.validationErrors).toEqual([{ path: "strategyVersionIds", message: expect.any(String) }]);
  });

  it("preserves validationErrors when present", () => {
    const reply = fakeReply();
    const error = new ProblemDetailsError(400, "VALIDATION_FAILED", "Invalid request", "bad input", [
      { path: "limit", message: "must be positive" },
    ]);
    const problem = toProblemDetails(fakeRequest(), reply, error);
    expect(problem.validationErrors).toEqual([{ path: "limit", message: "must be positive" }]);
  });
});
