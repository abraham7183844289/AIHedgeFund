import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { membershipRoleEnum } from "./enums.js";

/**
 * Spec section 14.4 lists `users`, `organisations`, `memberships`, `roles`,
 * `api_keys`, `service_accounts` under "Identity and access" with no
 * field-level shape given (Clerk handles auth per CLAUDE.md's tech
 * choices). CLAUDE_CODE_BUILD_PROMPT.md's milestone list narrows this to
 * just organisations/users/memberships, so `role` here is a plain enum
 * column rather than a separate `roles` table.
 */
export const organisations = pgTable("organisations", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  clerkOrgId: text("clerk_org_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("organisations_clerk_org_id_idx").on(table.clerkOrgId)]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  clerkUserId: text("clerk_user_id").notNull(),
  email: text("email").notNull(),
  displayName: text("display_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("users_clerk_user_id_idx").on(table.clerkUserId)]);

export const memberships = pgTable("memberships", {
  id: uuid("id").primaryKey(),
  organisationId: uuid("organisation_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: membershipRoleEnum("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("memberships_org_user_idx").on(table.organisationId, table.userId),
]);
