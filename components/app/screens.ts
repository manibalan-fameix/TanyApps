import type { AdminNavSpec } from "@/components/admin/nav-config"

/** Where a screen sits in the phone app: a tab, a list one step in, or a task (a form or one record) that takes the whole screen. */
type Spec = Pick<AdminNavSpec, "groups" | "catalogueTab" | "inboxTab">

export const MORE = "/more"

export const tabRoots = (nav: Spec): string[] => ["/dashboard", nav.catalogueTab.href, nav.inboxTab.href, MORE]

const pagesOf = (nav: Spec) => nav.groups.flatMap((g) => g.items.map((i) => i.url))

/** Forms, settings and single records hide the tab bar, as a pushed screen does in a phone app. */
export function isTaskScreen(pathname: string, nav: Spec): boolean {
  if (tabRoots(nav).includes(pathname) || pathname === "/settings") return false
  return pathname.endsWith("/new") || !pagesOf(nav).includes(pathname)
}

/** The screen the back arrow opens when there is no earlier screen to return to, such as after opening a link from WhatsApp. */
export function parentScreen(pathname: string, nav: Spec): string {
  if (pathname === "/cabs/settings") return "/settings"
  const parent = [...pagesOf(nav), ...tabRoots(nav)].filter((url) => pathname.startsWith(`${url}/`)).sort((a, b) => b.length - a.length)[0]
  return parent ?? MORE
}

/** The screens visited so far, after opening `pathname`. Returning to the one before drops the last. */
export function visit(stack: string[], pathname: string): string[] {
  if (stack.at(-1) === pathname) return stack
  return stack.at(-2) === pathname ? stack.slice(0, -1) : [...stack, pathname]
}
