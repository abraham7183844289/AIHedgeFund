import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { Database } from "@arf-os/db";
import { schema } from "@arf-os/db";
import { ForwardSignalSchema } from "@arf-os/contracts";
import { validateSignalAgainstManifest } from "@arf-os/paper-engine";
import { publishDomainEvent } from "@arf-os/event-bus";
import { ProblemDetailsError } from "../problem-details.js";

const TradingViewWebhookBodySchema = ForwardSignalSchema.omit({ forwardSignalId: true, idempotencyKey: true });

const TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 120;

/**
 * No @fastify/rate-limit or Redis-backed limiter in this environment
 * (see @arf-os/event-bus's README) -- an in-memory sliding window keyed
 * by deployment token, sufficient for CLAUDE.md section 19's "rate
 * limit public endpoints" given this is a single-process apps/api.
 * Resets on restart and doesn't share state across horizontal
 * replicas -- both explicitly out of scope for this phase.
 */
const requestTimestampsByToken = new Map<string, number[]>();

function isRateLimited(token: string): boolean {
  const now = Date.now();
  const timestamps = (requestTimestampsByToken.get(token) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  timestamps.push(now);
  requestTimestampsByToken.set(token, timestamps);
  return timestamps.length > RATE_LIMIT_MAX_REQUESTS;
}

/**
 * CLAUDE.md section 16.1, exactly: validate deployment state, strict
 * JSON schema validation, validate against the deployment manifest,
 * check timestamp tolerance, calculate the idempotency key, store the
 * raw safe payload, enqueue processing, return quickly. Paper-logic
 * execution (@arf-os/paper-engine's buildPaperOrder/simulateFill) does
 * NOT happen here -- apps/worker-forward picks up the
 * `forward_signal.received` outbox event asynchronously. No
 * `preHandler` auth: the high-entropy `:deploymentToken` path segment
 * (spec section 13.6) is the authentication, since the sender (a
 * TradingView alert) can't be configured with a custom Authorization
 * header.
 */
export function registerWebhookRoutes(app: FastifyInstance, db: Database): void {
  app.post<{ Params: { deploymentToken: string } }>("/v1/webhooks/tradingview/:deploymentToken", async (request, reply) => {
    const { deploymentToken } = request.params;

    if (isRateLimited(deploymentToken)) {
      throw new ProblemDetailsError(429, "RATE_LIMITED", "Too many requests", "This deployment's webhook has exceeded its rate limit.");
    }

    const [deployment] = await db.select().from(schema.forwardDeployments).where(eq(schema.forwardDeployments.webhookToken, deploymentToken)).limit(1);
    if (!deployment) {
      throw new ProblemDetailsError(404, "UNKNOWN_DEPLOYMENT_TOKEN", "Unknown deployment token", "No forward deployment matches this webhook token.");
    }
    if (deployment.status !== "ACTIVE") {
      throw new ProblemDetailsError(400, "DEPLOYMENT_NOT_ACTIVE", "Deployment is not active", `Deployment status is ${deployment.status}, not ACTIVE.`);
    }

    const parsed = TradingViewWebhookBodySchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ProblemDetailsError(
        400,
        "INVALID_SIGNAL_PAYLOAD",
        "Invalid signal payload",
        "The webhook body did not match the expected arf.signal.v1 schema.",
        parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
      );
    }
    const signal = parsed.data;

    if (signal.deploymentId !== deployment.id) {
      throw new ProblemDetailsError(400, "DEPLOYMENT_ID_MISMATCH", "Deployment ID mismatch", "The payload's deploymentId does not match the URL's deployment token.");
    }

    const manifestCheck = validateSignalAgainstManifest(
      {
        strategyVersionId: signal.strategyVersionId,
        symbol: signal.symbol,
        timeframe: signal.timeframe,
        eventType: signal.eventType,
        price: signal.price,
        stopPrice: signal.stopPrice,
        targetPrice: signal.targetPrice,
      },
      {
        strategyVersionId: deployment.strategyVersionId,
        symbol: deployment.symbol,
        timeframe: deployment.timeframe,
        quantityModel: deployment.quantityModel,
        quantityValue: Number(deployment.quantityValue),
      },
    );
    if (manifestCheck.status === "REJECTED") {
      throw new ProblemDetailsError(400, "MANIFEST_MISMATCH", "Signal does not match the deployment manifest", manifestCheck.reason);
    }

    const sentAtMs = Date.parse(signal.sentAt);
    if (Math.abs(Date.now() - sentAtMs) > TIMESTAMP_TOLERANCE_MS) {
      throw new ProblemDetailsError(400, "TIMESTAMP_OUT_OF_TOLERANCE", "Signal timestamp out of tolerance", `sentAt (${signal.sentAt}) is more than ${TIMESTAMP_TOLERANCE_MS / 1000}s from server time.`);
    }

    // Spec section 13.7's formula names "order_id"; the wire payload has no such field, only eventId -- the only unique-per-alert identifier actually available (see packages/contracts' ForwardSignalSchema doc comment).
    const idempotencyKey = createHash("sha256")
      .update(`${signal.deploymentId}${signal.strategyVersionId}${signal.eventType}${signal.barTime}${signal.eventId}`)
      .digest("hex");

    const [existing] = await db.select({ id: schema.signalEvents.id }).from(schema.signalEvents).where(eq(schema.signalEvents.idempotencyKey, idempotencyKey)).limit(1);
    if (existing) {
      reply.status(200);
      return { status: "already_processed", signalEventId: existing.id };
    }

    const signalEventId = await db.transaction(async (tx) => {
      const id = crypto.randomUUID();
      await tx.insert(schema.signalEvents).values({
        id,
        forwardDeploymentId: deployment.id,
        eventType: signal.eventType,
        eventId: signal.eventId,
        idempotencyKey,
        rawPayload: signal,
        barTime: new Date(signal.barTime),
        sentAt: new Date(signal.sentAt),
      });
      await tx.update(schema.forwardDeployments).set({ lastSignalAt: new Date(), updatedAt: new Date() }).where(eq(schema.forwardDeployments.id, deployment.id));
      await publishDomainEvent(tx, {
        eventType: "forward_signal.received",
        eventTypeVersion: "1.0.0",
        aggregateId: id,
        aggregateVersion: 1,
        correlationId: id,
        actor: { type: "SYSTEM", id: "tradingview-webhook" },
        payload: { signalEventId: id, forwardDeploymentId: deployment.id },
        traceId: (request.headers["x-trace-id"] as string | undefined) ?? id,
      });
      return id;
    });

    reply.status(202);
    return { status: "accepted", signalEventId };
  });
}
