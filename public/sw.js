// The vendor app's service worker. A page opened without internet shows /offline.html instead of the browser's error, and new-order
// and new-lead alerts (lib/push) are shown even when the app is closed. Nothing but that one page is stored. Orders, customers and prices always come from the server, so no shop data stays on a shared phone.
const CACHE = "tany-offline-v1"
const PAGE = "/offline.html"

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(PAGE, { cache: "reload" }))).then(() => self.skipWaiting()))
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("tany-offline-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return
  event.respondWith(fetch(event.request).catch(() => caches.match(PAGE).then((page) => page || Response.error())))
})

// Every push must show something, or the browser takes the permission away. While the app is on screen it is shown without a sound,
// because the app announces the order itself. News it does not announce (a car lead) comes with `loud`.
self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // Unreadable: the plain words below are shown.
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) =>
      self.registration.showNotification(data.title || "New order", {
        body: data.body || "Open Tany to see it.",
        icon: "/brand/icon-192.png",
        tag: data.tag || "order",
        data: { url: data.url || "/orders" },
        silent: !data.loud && windows.some((w) => w.visibilityState === "visible"),
      }),
    ),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  // Only ever a page of this app.
  const wanted = new URL(event.notification.data?.url || "/orders", self.location.origin)
  const url = wanted.origin === self.location.origin ? wanted.href : self.location.origin + "/orders"
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => w.visibilityState === "visible") || windows[0]
      if (!open) return self.clients.openWindow(url)
      try {
        await open.focus()
        if (await open.navigate(url)) return
      } catch {
        // This window cannot be steered: open a new one.
      }
      return self.clients.openWindow(url)
    }),
  )
})
