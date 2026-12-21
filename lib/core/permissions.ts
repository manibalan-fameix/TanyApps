/**
 * Who may move money. One place, so the rule is the same everywhere and a new role is a one-line change here.
 *
 * Refunding sends a customer's money back out of the business, so it is the owner's decision by default. Ordinary staff take and
 * prepare orders and bookings but cannot refund. This is enforced in the server actions, before anything changes; hiding a button
 * is not authorization.
 */
export type TeamRole = "owner" | "manager" | "staff"

/**
 * Who may change how one shop runs day to day: hours, ordering rules, location and range, delivery zones and partners, coupons, banners,
 * the home page, storefront words, return rules, monthly offer and tables. Money leaving the business, plans, payouts, the team, the
 * web address, business details, colours, connected software and other branches stay with the owner.
 */
export const canManageShop = (role: TeamRole | null | undefined): boolean => role === "owner" || role === "manager"
export const MANAGER_ONLY = "Only the owner or a manager can change these."

export const canRefund = (role: TeamRole | null | undefined): boolean => role === "owner"

export const REFUND_DENIED = "Only the owner can refund a payment."
