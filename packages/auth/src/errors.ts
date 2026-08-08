/**
 * Typed domain errors per CLAUDE.md section 7.5 — never throw a bare Error
 * for an expected auth-boundary condition.
 */
export class UnauthenticatedError extends Error {
  constructor(message = "No valid session.") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

/**
 * Thrown by requireOrganisationMembership when a client-supplied
 * organisation ID has no matching membership row for the caller — the code
 * form of CLAUDE.md section 19's "never trust a client-supplied
 * organisation ID without membership checks."
 */
export class ForbiddenError extends Error {
  constructor(message = "Not a member of this organisation.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/** Thrown when a Clerk webhook's svix signature fails verification. */
export class WebhookVerificationError extends Error {
  constructor(message = "Webhook signature verification failed.") {
    super(message);
    this.name = "WebhookVerificationError";
  }
}
