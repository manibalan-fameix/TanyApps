import { sql } from "drizzle-orm"
import { boolean, check, foreignKey, index, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import type { BusinessHours } from "../../hours"
import type { DealerTheme } from "../../theme/tokens"
import { dealerRole, industry } from "./enums.ts"
import { users } from "./auth.ts"

export const dealers = pgTable("dealers", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  displayName: text("display_name").notNull(),
  /** Kind of business (see lib/industries.ts). Every row created before industries existed is a motors dealer. */
  industry: industry("industry").notNull().default("motors"),
  /** Kind of shop for retail businesses (lib/verticals/retail-types.ts): "grocery", "textile", ... Null for every other industry. */
  businessType: text("business_type"),
  /** Restaurant ordering rules (see lib/restaurant/settings.ts). Null until the owner changes the defaults. */
  /** Public storefront text: tagline, story, address, email (see lib/restaurant/profile.ts). */
  profile: jsonb("profile").$type<Record<string, unknown>>(),
  /** Where the business is and how far it serves (see lib/restaurant/service-area.ts). Null until the owner sets it. */
  seoEnrolled: boolean("seo_enrolled").notNull().default(false),
  publicLocation: jsonb("public_location").$type<import("../../seo/location").PublicLocation>(),
  serviceArea: jsonb("service_area").$type<Record<string, unknown>>(),
  orderSettings: jsonb("order_settings").$type<Record<string, unknown>>(),
  logoUrl: text("logo_url"),
  theme: jsonb("theme").$type<DealerTheme>().notNull(),
  plan: text("plan").notNull().default("starter"),
  billingCycle: text("billing_cycle").notNull().default("monthly"),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  /** Razorpay subscription id and its last known status (created, authenticated, active, ...). */
  /** A plan change bought mid-period: it takes over at `nextPlanStartsAt`, when the period already paid for ends. */
  nextPlan: text("next_plan"),
  nextBillingCycle: text("next_billing_cycle"),
  nextPlanStartsAt: timestamp("next_plan_starts_at", { withTimezone: true }),
  /** Set when the owner cancels. Access continues until the period already covered ends. */
  cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
  /** End of the period the last successful charge covers. */
  paidThrough: timestamp("paid_through", { withTimezone: true }),
  subscriptionId: text("subscription_id"),
  subscriptionStatus: text("subscription_status"),
  city: text("city").notNull().default("Chennai"),
  phone: text("phone"),
  // Added beyond the spec: test-drive slots come from configured hours (7.2).
  businessHours: jsonb("business_hours").$type<BusinessHours>(),
  /** Razorpay Route linked account: buyer booking payments transfer here, not into our balance. */
  razorpayAccountId: text("razorpay_account_id"),
  /** Mirrors Razorpay's account/product state: created, needs_clarification, activated, suspended. */
  razorpayAccountStatus: text("razorpay_account_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

/** One customer-payment gateway connection per brand. Secrets are encrypted before they reach this table. */
export const dealerPaymentGateways = pgTable(
  "dealer_payment_gateways",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("razorpay"),
    keyId: text("key_id").notNull(),
    secretEnc: text("secret_enc").notNull(),
    webhookSecretEnc: text("webhook_secret_enc"),
    credentialsEnc: text("credentials_enc"),
    status: text("status").notNull().default("connected"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("dealer_payment_gateways_dealer_uq").on(t.dealerId)],
)

export const dealerDomains = pgTable(
  "dealer_domains",
  {
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    hostname: text("hostname").notNull().unique(),
    /** Set while the domain is serving: ownership proved and the certificate issued. Cleared if Cloudflare reports it stopped working. */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** The owner's TXT record must carry this (lib/domains/hostname.ts). It proves ownership before Cloudflare hears of the name. */
    verificationToken: text("verification_token"),
    /** Cloudflare for SaaS custom hostname id. Null until ownership is proved. */
    cfHostnameId: text("cf_hostname_id"),
    /** When the owner confirmed this as the business's main address. The default address redirects here only while verified_at is also set. */
    primaryAt: timestamp("primary_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  },
  (t) => [index("dealer_domains_dealer_idx").on(t.dealerId), uniqueIndex("dealer_domains_one_per_dealer_uq").on(t.dealerId)],
)

export const dealerUsers = pgTable(
  "dealer_users",
  {
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: dealerRole("role").notNull().default("staff"),
  },
  (t) => [primaryKey({ columns: [t.dealerId, t.userId] }), index("dealer_users_user_idx").on(t.userId)],
)

/**
 * An invitation to join one business as staff. The person proves who they are by signing in with their own verified Firebase identity
 * (see lib/tenant/invites.ts); nobody ever sets another person's credentials. Only a hash of the secret token is stored, and the invited
 * contact is stored as keyed hashes (plus an encrypted copy so the owner can recognise it in the list).
 */
export const teamInvites = pgTable(
  "team_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    /** Staff only: an invitation can never grant ownership (also enforced by a CHECK). */
    role: dealerRole("role").notNull().default("staff"),
    /** sha256 hex of the secret token in the invitation link. The token itself is never stored. */
    tokenHash: text("token_hash").notNull().unique(),
    /** blindIndex("email", lower-cased address) and blindIndex("phone", E.164): what a verified identity is matched against. */
    emailHash: text("email_hash"),
    phoneHash: text("phone_hash"),
    /** The invited address or number, encrypted, for the owner's list only. */
    contactEnc: text("contact_enc").notNull(),
    invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedBy: text("accepted_by").references(() => users.id, { onDelete: "set null" }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    index("team_invites_dealer_idx").on(t.dealerId, t.createdAt),
    // At most one open invitation per contact per business; creating a new one revokes the old one first.
    uniqueIndex("team_invites_open_email_uq").on(t.dealerId, t.emailHash).where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null and ${t.emailHash} is not null`),
    uniqueIndex("team_invites_open_phone_uq").on(t.dealerId, t.phoneHash).where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null and ${t.phoneHash} is not null`),
    check("team_invites_staff_only", sql`${t.role} = 'staff'`),
    check("team_invites_has_contact", sql`${t.emailHash} is not null or ${t.phoneHash} is not null`),
  ],
)

/**
 * Who on a team is a manager: staff who also run the shop's day-to-day settings (lib/core/permissions.ts). A row is for a team member, or
 * for an open invitation that makes its person one when accepted. Kept apart from `dealer_users`, so a version of the app that does not
 * know managers, or a database without migration 0062, sees ordinary staff. Leaving the team removes the row.
 */
export const teamManagers = pgTable(
  "team_managers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealerId: uuid("dealer_id").notNull().references(() => dealers.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    inviteId: uuid("invite_id").references(() => teamInvites.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: "team_managers_member_fk", columns: [t.dealerId, t.userId], foreignColumns: [dealerUsers.dealerId, dealerUsers.userId] }).onDelete("cascade"),
    uniqueIndex("team_managers_user_uq").on(t.dealerId, t.userId),
    uniqueIndex("team_managers_invite_uq").on(t.inviteId),
    check("team_managers_one_of", sql`(${t.userId} is null) <> (${t.inviteId} is null)`),
  ],
)
