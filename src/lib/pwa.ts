/** The only app-shell registrar. Never cache the editor, previews or OAuth. */
export async function registerAppWorker() {
  if (!("serviceWorker" in navigator)) return;
  const host = window.location.hostname.toLowerCase();
  const label = host.split(".")[0] ?? "";
  const lovableHost = /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
  const preview = lovableHost && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label));
  const editor = /(^|\.)(lovableproject(?:-dev)?\.com|beta\.lovable\.dev)$/.test(host);
  const refused = !import.meta.env.PROD || window.self !== window.top || preview || editor || new URLSearchParams(window.location.search).get("sw") === "off";
  if (refused) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.filter((r) => [r.active, r.waiting, r.installing].some((w) => w && new URL(w.scriptURL).pathname === "/sw.js")).map((r) => r.unregister()));
    return;
  }
  const registration = await navigator.serviceWorker.register("/sw.js");
  try {
    const cache = await caches.open(`workbox-runtime-${registration.scope}`);
    if (!(await cache.match(location.pathname))) await cache.add(location.pathname);
  } catch { /* Offline visits cannot seed a new page. */ }
}
