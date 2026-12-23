// Dynamic sitemap (21 Dec 2026): static pages + every panel/app detail URL
// from public Firestore, edge-cached 6 hours to protect the free quota.
// Falls back to the static list alone when Firestore is unavailable.
import { ORIGIN, esc, fetchItems, itemSlug } from "./_lib/seo.js";

const STATIC = [
  ["/", "daily", "1.0"], ["/panels", "daily", "0.9"], ["/apps", "daily", "0.9"],
  ["/about", "monthly", "0.6"], ["/contact", "monthly", "0.6"],
  ["/privacy", "monthly", "0.4"], ["/terms", "monthly", "0.4"],
  ["/disclaimer", "monthly", "0.4"], ["/dmca", "monthly", "0.4"],
];
// Firestore timestamps arrive as {seconds,nanoseconds} / {_seconds,_nanoseconds}
// objects (D1 snapshot), ISO strings, epoch numbers, or Date — String(obj)
// produced "[object Ob" lastmod values that broke Search Console (23 Dec 2026).
function lastmodDate(v) {
  let t = NaN;
  if (v instanceof Date) t = v.getTime();
  else if (typeof v === "number") t = v > 1e12 ? v : v * 1000;
  else if (typeof v === "string") t = Date.parse(v);
  else if (v && typeof v === "object") {
    const s = typeof v.seconds === "number" ? v.seconds
      : typeof v._seconds === "number" ? v._seconds : NaN;
    if (Number.isFinite(s)) t = s * 1000;
    else if (typeof v.toDate === "function") { try { t = v.toDate().getTime(); } catch { t = NaN; } }
  }
  if (!Number.isFinite(t) || t <= 0) return "";
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}
export async function onRequestGet(context) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = STATIC.map(([path, freq, pri]) =>
    `<url><loc>${ORIGIN}${path}</loc><lastmod>${today}</lastmod><changefreq>${freq}</changefreq><priority>${pri}</priority></url>`);
  const items = await fetchItems(context?.env, context);
  for (const p of items.filter(x=>!["unlisted","private"].includes(String(x.visibility||"public").toLowerCase()))) {
    const type = p.type === "app" ? "app" : "panel";
    const lastmod = lastmodDate(p.updatedAt) || lastmodDate(p.createdAt);
    const img = (p.coverUrl || p.logoUrl) ? `${ORIGIN}/og/${type}/${itemSlug(p)}` : "";
    urls.push(`<url><loc>${ORIGIN}/${type}/${itemSlug(p)}</loc>` +
      (lastmod ? `<lastmod>${lastmod}</lastmod>` : "") +
      `<changefreq>weekly</changefreq><priority>0.8</priority>` +
      (img ? `<image:image><image:loc>${esc(img)}</image:loc><image:title>${esc(p.name)}</image:title></image:image>` : "") +
      `</url>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    urls.join("\n") + `\n</urlset>\n`;
  return new Response(xml, { headers: {
    "content-type": "application/xml; charset=utf-8",
    "cache-control": "public, max-age=300, s-maxage=21600",
  } });
}
