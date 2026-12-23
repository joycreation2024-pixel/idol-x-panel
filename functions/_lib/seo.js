// Shared SEO rendering for /panel/<slug>, /app/<slug> and /sitemap.xml
// (21 Dec 2026, user order: every panel/app gets its own indexable Google
// page). Server-renders title/meta/canonical/schema + a <noscript> article
// into the SPA shell, so Google sees a unique page per item even before JS
// runs. Item data comes from public Firestore REST, edge-cached for 6 hours
// to protect the free quota; if Firestore is unavailable (quota), the page
// still renders from the slug alone and the SPA takes over for visitors.
export const ORIGIN = "https://idol-x-panelofficial.pages.dev";
const MASK = ["name","type","visibility","description","about","coverUrl","logoUrl","version","size","category","createdAt","updatedAt"]
  .map(f => "mask.fieldPaths=" + f).join("&");
const FIRESTORE = "https://firestore.googleapis.com/v1/projects/idol-x-panel/databases/(default)/documents/panels?pageSize=100&" + MASK;

export function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
export function baseSlug(name) {
  return String(name || "panel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "panel";
}
export function itemSlug(p) {
  return `${baseSlug(p.name)}-${String(p.id).slice(0, 6).toLowerCase()}`;
}
function fieldValue(v) {
  if (!v || typeof v !== "object") return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fieldValue);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fieldValue(x)]));
  return undefined;
}
// Public panels/apps list, edge-cached. Returns [] when Firestore is down.
export async function fetchItems(env) {
  // D1 first once bound+synced (22 Dec 2026 migration); Firestore fallback.
  try {
    const { readFromD1 } = await import("./public-data.js");
    const d1 = await readFromD1(env);
    if (d1?.panels?.length) return d1.panels;
  } catch {}
  try {
    const r = await fetch(FIRESTORE, { cf: { cacheTtl: 21600, cacheTtlByStatus: { "200-299": 21600, "404": 300, "500-599": 60 }, cacheEverything: true } });
    if (!r.ok) return [];
    const d = await r.json();
    return (d.documents || []).map((doc) => {
      const p = { id: doc.name.split("/").pop() };
      for (const [k, v] of Object.entries(doc.fields || {})) p[k] = fieldValue(v);
      return p;
    }).filter((p) => p.name);
  } catch { return []; }
}
export function findItem(items, slug, type) {
  const q = String(slug || "").toLowerCase();
  const pool = items.filter((p) => (type === "app") === (p.type === "app"));
  return pool.find((p) => itemSlug(p) === q)
    || pool.find((p) => baseSlug(p.name) === q || itemSlug(p).startsWith(q + "-"))
    || pool.find((p) => q.startsWith(baseSlug(p.name) + "-"))
    || null;
}
// Share-preview image: admin uploads are stored as data: URLs, which
// WhatsApp/Telegram/Facebook crawlers cannot use as og:image. Serve the
// same image over https at /og/<type>/<slug> instead (23 Dec 2026).
export function itemImage(p) {
  return String(p?.coverUrl || p?.logoUrl || "").trim();
}
export function ogVersion(p) {
  const raw = p?.updatedAt ?? p?.createdAt;
  const t = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
  if (Number.isFinite(t) && t > 0) return String(Math.floor(t > 1e12 ? t / 1000 : t));
  const s = itemImage(p);
  let h = 2166136261;
  const step = Math.max(1, Math.floor(s.length / 512));
  for (let i = 0; i < s.length; i += step) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export function ogImageUrl(p, type) {
  const vis = String(p?.visibility || "public").toLowerCase();
  if (!p || vis === "private" || !itemImage(p)) return `${ORIGIN}/icon-512.png`;
  return `${ORIGIN}/og/${type}/${itemSlug(p)}?v=${ogVersion(p)}`;
}
const OG_TYPES = { "image/jpeg": 1, "image/jpg": 1, "image/png": 1, "image/webp": 1, "image/gif": 1 };
export function decodeDataUrl(s) {
  const m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(String(s || ""));
  if (!m) return null;
  let type = (m[1] || "").toLowerCase();
  if (type === "image/jpg") type = "image/jpeg";
  if (!OG_TYPES[type] || !m[2]) return null;
  try {
    const bin = atob(m[3].replace(/\s/g, ""));
    if (!bin.length || bin.length > 8 * 1024 * 1024) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { type, bytes };
  } catch { return null; }
}
export async function serveOgImage(context, type) {
  const fallback = () => Response.redirect(`${ORIGIN}/icon-512.png`, 302);
  try {
    const slug = decodeURIComponent(context.params.slug || "").toLowerCase();
    const p = findItem(await fetchItems(context.env), slug, type);
    const vis = String(p?.visibility || "public").toLowerCase();
    if (!p || vis === "private") return fallback();
    const img = itemImage(p);
    if (!img) return fallback();
    if (/^https:\/\//i.test(img)) return Response.redirect(img, 302);
    const decoded = decodeDataUrl(img);
    if (!decoded) return fallback();
    return new Response(decoded.bytes, { headers: {
      "content-type": decoded.type,
      "cache-control": "public, max-age=86400, s-maxage=604800",
    } });
  } catch { return fallback(); }
}
function nameFromSlug(slug) {
  // Drop the trailing 6-char id suffix the SPA adds, title-case the rest.
  const parts = String(slug || "").split("-").filter(Boolean);
  if (parts.length > 1 && /^[a-z0-9]{6}$/.test(parts[parts.length - 1])) parts.pop();
  return parts.map((w) => w.length <= 3 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(" ") || "IDOL X PANEL";
}
export async function renderItemPage(context, type) {
  const slug = decodeURIComponent(context.params.slug || "").toLowerCase();
  const items = await fetchItems(context.env);
  const p = findItem(items, slug, type);
  const vis = ["unlisted","private"].includes(String(p?.visibility||"public").toLowerCase()) ? String(p.visibility).toLowerCase() : "public";
  const name = vis==="private" ? "IDOL X PANEL" : (p?.name || nameFromSlug(slug));
  const isApp = type === "app";
  const canonical = p ? `${ORIGIN}/${type}/${itemSlug(p)}` : `${ORIGIN}/${type}/${slug}`;
  const title = isApp
    ? `${name} — Android App Download | IDOL X PANEL`
    : `${name} — Free Fire Panel Download OB56 | IDOL X PANEL`;
  const rawDesc = vis==="private" ? "" : String(p?.description || p?.about || "").replace(/\s+/g, " ").trim();
  const desc = (rawDesc || `${name} download on IDOL X PANEL — working status, version, file size, screenshots, ratings and safety warnings. Login and subscribe to download.`).slice(0, 160);
  const image = ogImageUrl(p, type);
  const hasOgImage = image !== `${ORIGIN}/icon-512.png`;
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "SoftwareApplication", name, description: desc, url: canonical,
        applicationCategory: "GameApplication", operatingSystem: "Android", inLanguage: "en",
        image, ...(p?.version ? { softwareVersion: String(p.version) } : {}),
        publisher: { "@id": ORIGIN + "/#organization" } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: ORIGIN + "/" },
        { "@type": "ListItem", position: 2, name: isApp ? "Gaming Apps" : "Free Fire Panels", item: ORIGIN + (isApp ? "/apps" : "/panels") },
        { "@type": "ListItem", position: 3, name, item: canonical } ] },
    ],
  };
  const shellUrl = new URL("/index.html", context.request.url);
  const shell = await context.env.ASSETS.fetch(shellUrl);
  let html = await shell.text();
  html = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${canonical}" />`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${esc(desc)}$2`);
  if (/<meta property="og:url"/.test(html)) html = html.replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${canonical}$2`);
  else html = html.replace("</head>", `<meta property="og:url" content="${canonical}" /></head>`);
  if (/<meta property="og:image" content=/.test(html)) html = html.replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${esc(image)}$2`);
  else html = html.replace("</head>", `<meta property="og:image" content="${esc(image)}" /></head>`);
  if (/<meta name="twitter:image" content=/.test(html)) html = html.replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${esc(image)}$2`);
  else html = html.replace("</head>", `<meta name="twitter:image" content="${esc(image)}" /></head>`);
  if (!/<meta name="twitter:card"/.test(html)) html = html.replace("</head>", `<meta name="twitter:card" content="summary_large_image" /></head>`);
  const ogW = hasOgImage ? "1280" : "512", ogH = hasOgImage ? "720" : "512";
  if (/<meta property="og:image:width" content=/.test(html)) html = html.replace(/(<meta property="og:image:width" content=")[^"]*(")/, `$1${ogW}$2`);
  else html = html.replace("</head>", `<meta property="og:image:width" content="${ogW}" /></head>`);
  if (/<meta property="og:image:height" content=/.test(html)) html = html.replace(/(<meta property="og:image:height" content=")[^"]*(")/, `$1${ogH}$2`);
  else html = html.replace("</head>", `<meta property="og:image:height" content="${ogH}" /></head>`);
  const facts = [p?.version ? `Version ${p.version}` : "", p?.size ? `Size ${p.size}` : "",
    "Status: Working", "Root: No root", p?.category ? `Category: ${p.category}` : ""].filter(Boolean).join(" · ");
  const noscript = `<noscript><article><h1>${esc(name)}</h1><p>${esc(desc)}</p><p>${esc(facts)}</p>` +
    `<p><a href="${ORIGIN}/${isApp ? "apps" : "panels"}">Browse all ${isApp ? "gaming apps" : "Free Fire panels"} on IDOL X PANEL</a></p></article></noscript>`;
  if (vis!=="public") html = html.replace("</head>", `<meta name="robots" content="noindex,nofollow" /></head>`);
  html = html.replace("</head>",
    `<script type="application/ld+json" id="detail-schema">${JSON.stringify(schema)}</script></head>`)
    .replace(/<body([^>]*)>/, `<body$1>${noscript}`);
  return new Response(html, { headers: {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "public, max-age=300, s-maxage=21600",
  } });
}
