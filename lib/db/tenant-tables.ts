import {
  accounts,
  appointments,
  auditLog,
  banners,
  blockedPeriods,
  campaignOrders,
  campaigns,
  campaignVisits,
  cabSettings,
  customerAddresses,
  customerContacts,
  customers,
  monthlyPlans,
  monthlyPlanItems,
  customerIdentities,
  tripEvents,
  trips,
  bookings,
  brandBranches,
  teamManagers,
  brands,
  carMedia,
  carViews,
  cars,
  coupons,
  cronRuns,
  paymentExceptions,
  dealerDomains,
  dealerPaymentGateways,
  dealerUsers,
  dealers,
  deliveryPartners,
  diningTables,
  driverDocuments,
  driverDutyLogs,
  drivers,
  deliveryZones,
  enquiries,
  expertSettings,
  erpApiKeys,
  erpConnections,
  erpDevicePairings,
  erpDevices,
  erpItemLinks,
  erpOrderExports,
  erpSyncRuns,
  leads,
  menuCategories,
  menuItems,
  notificationOptins,
  notifications,
  orderLocations,
  orderReturnLines,
  orderReturns,
  orders,
  packages,
  priceEvents,
  pushDevices,
  rcLookups,
  rateCards,
  rateSurcharges,
  rcTransfers,
  returnMedia,
  returnMessages,
  rentals,
  shipments,
  shippingAccounts,
  reviews,
  routeDistances,
  securityAuditEvents,
  vendorOtpBlocks,
  emailSuppressions,
  phoneVerifications,
  stockAdjustments,
  tableBookings,
  tableHolds,
  teamInvites,
  usageCounters,
  usageEvents,
  usageLimits,
  users,
  userProductPhones,
  variants,
  vehicleClasses,
  vehicleDocuments,
  vehicles,
  whatsappAccounts,
  whatsappBots,
  whatsappChatMessages,
  whatsappConversations,
  whatsappMessageTemplates,
  whatsappTemplates,
} from "./schema/index.ts"

/**
 * The allow-list of tenant data. scopedDb() builds one scoped repository per entry, and tests/tenant-leak.test.ts fails
 * when a schema table is in none of the lists below. So a new table is either scoped or consciously declared global; it
 * can never be silently unscoped.
 *
 * A vertical adds its tables to its own group. Every new table carries `dealer_id` and goes in a DIRECT group.
 */

/** Tables every industry uses. */
const PLATFORM_DIRECT = { dealerUsers, teamManagers, brandBranches, dealerDomains, dealerPaymentGateways, coupons, reviews, enquiries, banners, notifications, notificationOptins, pushDevices, phoneVerifications, auditLog, teamInvites, campaigns, campaignVisits, campaignOrders } as const

/** TanyMotos. */
const MOTORS_DIRECT = { cars, leads, bookings } as const

/** TanyEats. */
const EATS_DIRECT = { monthlyPlans, monthlyPlanItems, tableBookings, diningTables, tableHolds, menuCategories, menuItems, orders, rentals, deliveryPartners, deliveryZones, stockAdjustments, orderLocations, orderReturns, orderReturnLines, returnMessages, returnMedia, whatsappAccounts, whatsappTemplates, whatsappMessageTemplates, whatsappBots, whatsappConversations, whatsappChatMessages } as const

/** TanyExpert. It also uses the TanyEats group: a service is a menu item and a booking is an order. */
const EXPERTS_DIRECT = { expertSettings, appointments } as const

/** ERP and billing-software connections (TanyRetail first). */
const ERP_DIRECT = { erpConnections, erpItemLinks, erpOrderExports, erpSyncRuns, erpApiKeys, erpDevices } as const

/** Courier accounts and the parcels booked with them (TanyRetail first). */
const SHIPPING_DIRECT = { shippingAccounts, shipments } as const

/** TanyCabs. */
const CABS_DIRECT = { vehicleClasses, vehicles, vehicleDocuments, blockedPeriods, drivers, driverDocuments, driverDutyLogs, rateCards, rateSurcharges, packages, cabSettings, customers, customerIdentities, customerAddresses, customerContacts, trips, tripEvents } as const

/** Tables carrying their own dealer_id. */
export const DIRECT_TENANT_TABLES = { ...PLATFORM_DIRECT, ...MOTORS_DIRECT, ...EATS_DIRECT, ...EXPERTS_DIRECT, ...ERP_DIRECT, ...SHIPPING_DIRECT, ...CABS_DIRECT } as const

/** Tables owned through a car (car_id). Scoped by an ownership subquery on cars. TanyMotos only: new tables use dealer_id. */
export const CHILD_TENANT_TABLES = { carMedia, rcLookups, carViews, rcTransfers, priceEvents } as const

/**
 * Tables that are deliberately not tenant-scoped: the tenant root itself, authentication, and shared reference data. Code
 * reads them only through lib/tenant, lib/auth and lib/variants (the raw client is blocked everywhere else by ESLint).
 */
export const GLOBAL_TABLES = { dealers, brands, users, accounts, userProductPhones, variants, cronRuns, routeDistances, paymentExceptions, securityAuditEvents, usageEvents, usageCounters, usageLimits, erpDevicePairings, vendorOtpBlocks, emailSuppressions } as const
