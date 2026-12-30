// Rend l'appli disponible hors ligne. Changer VERSION à chaque mise à jour des fichiers.
const VERSION = "classeurs-1";
const FICHIERS = ["./", "index.html", "app.js", "coffre.js", "pdf.min.js", "pdf.worker.min.js", "fflate.js", "manifest.webmanifest", "icone-192.png", "icone-512.png", "barlow-400.woff2", "barlow-500.woff2", "barlow-600.woff2", "barlow-condensed-600.woff2"];
addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: "reload" }))))));
addEventListener("activate", e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n.startsWith("classeurs-") && n !== VERSION).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener("message", e => { if (e.data === "maj") skipWaiting(); });
async function partage(r) { // fichiers reçus d'une autre appli : gardés le temps d'ouvrir le classeur
  try {
    const c = await caches.open("partage"); let i = 0;
    for (const f of (await r.formData()).getAll("fichiers")) if (f.size) await c.put(`./recu-${Date.now()}-${i++}`, new Response(f, { headers: { "content-type": f.type || "application/octet-stream", "x-nom": encodeURIComponent(f.name || "Document") } }));
  } catch {}
  return Response.redirect("./", 303);
}
addEventListener("fetch", e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin) return;
  if (e.request.method === "POST" && u.pathname.endsWith("/partage")) { e.respondWith(partage(e.request)); return; }
  if (e.request.method !== "GET") return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
