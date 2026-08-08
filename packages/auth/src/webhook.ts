import { Webhook } from "svix";
import type { Database } from "@arf-os/db";
import type { MembershipRole } from "./context.js";
import { WebhookVerificationError } from "./errors.js";
import { removeMembership, syncMembership, syncOrganisation, syncUser } from "./sync.js";

export interface SvixHeaders {
  "svix-id": string;
  "svix-timestamp": string;
  "svix-signature": string;
}

/**
 * Verifies a Clerk webhook's svix signature and returns the parsed event.
 * Pure HMAC verification against a shared secret — genuinely testable
 * without a live Clerk account (see tests/webhook.test.ts).
 */
export function verifyClerkWebhookSignature(
  payload: string,
  headers: SvixHeaders,
  secret: string,
): { type: string; data: unknown } {
  const webhook = new Webhook(secret);
  try {
    return webhook.verify(payload, headers) as { type: string; data: unknown };
  } catch (error) {
    throw new WebhookVerificationError(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Clerk's org-membership role strings (e.g. "org:admin", "org:member") are
 * a Clerk-configured convention, not something the spec defines — this
 * mapping is a documented simplification (see README) pending real Clerk
 * role configuration.
 */
function mapClerkRole(clerkRole: string): MembershipRole {
  if (clerkRole.endsWith(":admin") || clerkRole.endsWith(":owner")) {
    return clerkRole.endsWith(":owner") ? "OWNER" : "ADMIN";
  }
  return "MEMBER";
}

interface ClerkUserData {
  id: string;
  email_addresses?: { email_address: string }[];
  first_name?: string | null;
  last_name?: string | null;
}

interface ClerkOrganizationData {
  id: string;
  name: string;
}

interface ClerkOrganizationMembershipData {
  role: string;
  organization: { id: string };
  public_user_data: { user_id: string };
}

/**
 * Dispatches a verified Clerk webhook event to the matching sync.ts
 * function. Unrecognised event types are ignored, not thrown on — Clerk
 * sends event types this package has no reason to act on.
 */
export async function handleClerkWebhookEvent(
  event: { type: string; data: unknown },
  db: Database,
): Promise<void> {
  switch (event.type) {
    case "user.created":
    case "user.updated": {
      const data = event.data as ClerkUserData;
      await syncUser(db, {
        clerkUserId: data.id,
        email: data.email_addresses?.[0]?.email_address ?? "",
        displayName: [data.first_name, data.last_name].filter(Boolean).join(" ") || null,
      });
      return;
    }
    case "organization.created":
    case "organization.updated": {
      const data = event.data as ClerkOrganizationData;
      await syncOrganisation(db, { clerkOrgId: data.id, name: data.name });
      return;
    }
    case "organizationMembership.created":
    case "organizationMembership.updated": {
      const data = event.data as ClerkOrganizationMembershipData;
      await syncMembership(db, {
        clerkUserId: data.public_user_data.user_id,
        clerkOrgId: data.organization.id,
        role: mapClerkRole(data.role),
      });
      return;
    }
    case "organizationMembership.deleted": {
      const data = event.data as ClerkOrganizationMembershipData;
      await removeMembership(db, {
        clerkUserId: data.public_user_data.user_id,
        clerkOrgId: data.organization.id,
      });
      return;
    }
    default:
      return;
  }
}
