// The workers two of the made-up pages start, as the server answers with them.

// The shared worker of the who-asks page says what it says it is, then tells its page that it
// has. A shared worker takes the app-wide user agent, where a page takes its session's.
export const WHO_ASKS_WORKER = `onconnect = ({ ports }) =>
  fetch("/said/worker/" + encodeURIComponent(navigator.userAgent))
    .then(() => ports[0].postMessage("asked"));`;
// The service worker of the steps page sends what the page asks it to, as an app that works offline
// does, so the request is of no page.
export const STEPS_WORKER = `addEventListener("activate", (event) => event.waitUntil(clients.claim()));
addEventListener("fetch", (event) => {
  if (event.request.url.endsWith("?by=worker")) event.respondWith(fetch(event.request));
});`;
