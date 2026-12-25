/**
 * The ordering settings a new professional starts with (lib/restaurant/settings.ts): visits only, and no GST until the owner sets a
 * rate, because most individual professionals are below the GST threshold.
 */
export const VISIT_ORDER_DEFAULTS = { visit: true, delivery: false, pickup: false, dineIn: false, gstPercent: 0 } as const
