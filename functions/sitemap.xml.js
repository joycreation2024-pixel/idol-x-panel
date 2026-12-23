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
export async function onRequestGet(context) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = STATIC.map(([path, freq, pri]) =>
    `<url><loc>${ORIGIN}${path}</loc><lastmod>${today}</lastmod><changefreq>${freq}</changefreq><priority>${pri}</priority></url>`);
  const items = await fetchItems(context?.env, context);
  for (const p of items.filter(x=>!["unlisted","private"].includes(String(x.visibility||"public").toLowerCase()))) {
    const type = p.type === "app" ? "app" : "panel";
    const upd = p.updatedAt || p.createdAt;
    const lastmod = upd ? String(upd).slice(0, 10) : today;
    const img = (p.coverUrl || p.logoUrl) ? `${ORIGIN}/og/${type}/${itemSlug(p)}` : "";
    urls.push(`<url><loc>${ORIGIN}/${type}/${itemSlug(p)}</loc><lastmod>${esc(lastmod)}</lastmod>` +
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
