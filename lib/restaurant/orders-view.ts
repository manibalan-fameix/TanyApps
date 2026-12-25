/** How the Orders page is shown, remembered per browser. A cookie, so the server draws the right view first time. */
export type OrdersViewName = "table" | "kanban"
export const ORDERS_VIEW_COOKIE = "orders_view"
export const readOrdersView = (value: string | undefined): OrdersViewName => (value === "kanban" ? "kanban" : "table")
