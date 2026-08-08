import { describe, expect, it } from "vitest";
import { createHmac, randomBytes } from "node:crypto";
import { verifyClerkWebhookSignature } from "../src/webhook.js";
import { WebhookVerificationError } from "../src/errors.js";

/**
 * Manually signs a payload per svix's documented algorithm (the same
 * scheme Clerk uses), independent of the `svix` package, so this test is
 * a genuine end-to-end check of verifyClerkWebhookSignature — no live
 * Clerk account or network access needed.
 */
function signPayload(secret: string, id: string, timestamp: string, payload: string): string {
  const secretBytes = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signedContent = `${id}.${timestamp}.${payload}`;
  const signature = createHmac("sha256", secretBytes).update(signedContent).digest("base64");
  return `v1,${signature}`;
}

describe("verifyClerkWebhookSignature", () => {
  const secret = `whsec_${randomBytes(32).toString("base64")}`;
  const payload = JSON.stringify({ type: "user.created", data: { id: "user_123" } });
  const id = "msg_test123";
  const timestamp = String(Math.floor(Date.now() / 1000));

  it("accepts a validly signed payload", () => {
    const headers = {
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": signPayload(secret, id, timestamp, payload),
    };
    const result = verifyClerkWebhookSignature(payload, headers, secret);
    expect(result).toEqual({ type: "user.created", data: { id: "user_123" } });
  });

  it("rejects a tampered payload", () => {
    const headers = {
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": signPayload(secret, id, timestamp, payload),
    };
    const tamperedPayload = JSON.stringify({ type: "user.created", data: { id: "user_999" } });
    expect(() => verifyClerkWebhookSignature(tamperedPayload, headers, secret)).toThrow(
      WebhookVerificationError,
    );
  });

  it("rejects a signature signed with the wrong secret", () => {
    const wrongSecret = `whsec_${randomBytes(32).toString("base64")}`;
    const headers = {
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": signPayload(wrongSecret, id, timestamp, payload),
    };
    expect(() => verifyClerkWebhookSignature(payload, headers, secret)).toThrow(
      WebhookVerificationError,
    );
  });
});
