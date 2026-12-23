// Builds the whole site into dist/ from the files in content/ and public/.
//
//   node build.mjs              build for westdrama.org
//   PREVIEW=1 node build.mjs    build with relative links, to open the files straight from disk
//
// Needs Node 18 or newer and nothing else: no npm install.

import { readFile, writeFile, mkdir, readdir, cp, rm, stat } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname, relative, posix } from "node:path";
import { parseYaml, frontMatter } from "./lib/yaml.mjs";
import { markdown, inline } from "./lib/markdown.mjs";

const PREVIEW = !!process.env.PREVIEW;
const DIST = "dist";
const site = parseYaml(await readFile("content/site.yml", "utf8"));
const TZ = site.timezone || "America/Anchorage";
const warnings = [];

// ---------- helpers ----------
const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const abs = (p) => (/^https?:/.test(p) ? p : site.url.replace(/\/$/, "") + p);
const strip = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const plain = (s = "") => strip(inline(String(s)));

async function readDir(dir) {
  if (!existsSync(dir)) return [];
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
  return Promise.all(files.map(async (f) => {
    const { data, body } = frontMatter(await readFile(join(dir, f), "utf8"));
    return { ...data, file: f, slug: data.slug || f.replace(/\.md$/, ""), body };
  }));
}

// Time zone offset for a date in Anchorage, like "-09:00" (or "-08:00" in summer).
function offset(date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T12:00:00Z`));
  const o = parts.find((p) => p.type === "timeZoneName").value.replace("GMT", "");
  return o || "+00:00";
}
const iso = (date, time = "19:00") => `${date}T${time}:00${offset(date)}`;
const fmt = (d, opts) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...opts }).format(d);
const dayName = (d) => fmt(d, { weekday: "long" });
const shortDate = (d) => fmt(d, { month: "short", day: "numeric" });
const longDate = (d) => fmt(d, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const clock = (d) => fmt(d, { hour: "numeric", minute: "2-digit" }).replace(":00", "");
const icsStamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
const todayAK = new Date(fmt(new Date(), { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/(\d+)\/(\d+)\/(\d+)/, "$3-$1-$2") + "T00:00:00Z");

function range(perfs) {
  if (!perfs.length) return "";
  const a = perfs[0].start, b = perfs.at(-1).start;
  const mo = (d) => fmt(d, { month: "long" }), dd = (d) => fmt(d, { day: "numeric" }), yy = (d) => fmt(d, { year: "numeric" });
  if (mo(a) === mo(b) && dd(a) === dd(b) && yy(a) === yy(b)) return `${mo(a)} ${dd(a)}, ${yy(a)}`;
  if (mo(a) === mo(b) && yy(a) === yy(b)) return `${mo(a)} ${dd(a)}–${dd(b)}, ${yy(a)}`;
  if (yy(a) === yy(b)) return `${mo(a)} ${dd(a)} – ${mo(b)} ${dd(b)}, ${yy(a)}`;
  return `${mo(a)} ${dd(a)}, ${yy(a)} – ${mo(b)} ${dd(b)}, ${yy(b)}`;
}

// Image size from the file header (PNG, JPEG, WebP), so pages don't jump while loading.
function imageSize(file) {
  try {
    const b = readFileSync(file);
    if (b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG") return [b.readUInt32BE(16), b.readUInt32BE(20)];
    if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
      const t = b.toString("ascii", 12, 16);
      if (t === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
      if (t === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      if (t === "VP8L") { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1], len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
        i += 2 + len;
      }
    }
  } catch {}
  return null;
}
const have = (src) => src && !/^https?:/.test(src) && existsSync(join("public", src));
const thumbOf = (src) => src.replace(/\.\w+$/, ".thumb.webp");

// A picture if the file is here, otherwise a poster drawn from the show's title and colours.
function picture(src, alt, { cls = "", eager = false, sizes = "100vw", show, vt } = {}) {
  const style = vt ? ` style="view-transition-name:${vt}"` : "";
  if (have(src)) {
    const wh = imageSize(join("public", src));
    const t = thumbOf(src);
    const srcset = have(t) ? ` srcset="${t} 640w, ${src} ${wh ? wh[0] : 2000}w" sizes="${sizes}"` : "";
    return `<img class="${cls}" src="${src}"${srcset} alt="${esc(alt)}"${wh ? ` width="${wh[0]}" height="${wh[1]}"` : ""} ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"${style}>`;
  }
  if (src) warnings.push(`missing image: ${src}`);
  const [a, b] = show?.colors || autoColors(show?.title || alt);
  return `<div class="art ${cls}" role="img" aria-label="${esc(alt)}" style="--a:${a};--b:${b}${vt ? `;view-transition-name:${vt}` : ""}"><span>${esc(show?.title || alt)}</span>${show?.when ? `<small>${esc(show.when)}</small>` : ""}</div>`;
}

// Drops <img> tags whose file isn't in public/ yet, so pages never show broken pictures.
function md(src) {
  return markdown(src).replace(/<img [^>]*src="(\/[^"]+)"[^>]*>/g, (tag, src) => (have(src) ? tag : (warnings.push(`missing image: ${src}`), "")));
}

// A steady colour pair from a title, so drawn posters differ from show to show.
function autoColors(t) {
  let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) % 360;
  return [`hsl(${h} 45% 24%)`, `hsl(${(h + 40) % 360} 85% 68%)`];
}

// ---------- content ----------
const shows = (await readDir("content/shows")).map((s) => {
  const perfs = (s.performances || []).map((p) => {
    const date = String(p.date);
    const start = new Date(iso(date, p.time || "19:00"));
    const end = p.end ? new Date(iso(date, p.end)) : new Date(start.getTime() + ((s.runtime || 120) + 15) * 60000);
    return { ...p, date, start, end, startIso: iso(date, p.time || "19:00"), endIso: end.toISOString() };
  }).sort((a, b) => a.start - b.start);
  const last = perfs.at(-1);
  const upcoming = !!last && last.end >= todayAK;
  const year = s.year || (perfs[0] ? Number(fmt(perfs[0].start, { year: "numeric" })) : 0);
  const url = `/shows/${s.slug}/`;
  const tickets = s.tickets || site.tickets_url;
  return { ...s, perfs, upcoming, year, url, tickets, when: perfs.length ? range(perfs) : String(year), camp: /camp/i.test(s.kind || "") };
}).sort((a, b) => (a.perfs[0]?.start || new Date(`${a.year}-06-01`)) - (b.perfs[0]?.start || new Date(`${b.year}-06-01`)));

const news = (await readDir("content/news")).map((n) => ({ ...n, date: String(n.date), url: `/news/${n.slug}/` }))
  .sort((a, b) => b.date.localeCompare(a.date));
const pages = Object.fromEntries((await readDir("content/pages")).map((p) => [p.slug, p]));

const upcoming = shows.filter((s) => s.upcoming);
const productions = upcoming.filter((s) => !s.camp);
const next = productions[0] || upcoming[0] || shows.filter((s) => s.perfs.length).at(-1);
const seasonName = next?.season || "";
const season = shows.filter((s) => s.season === seasonName);
const past = shows.filter((s) => !s.upcoming && !s.camp).reverse();

// ---------- page frame ----------
const assetName = async (src, name, ext) => {
  const h = createHash("sha256").update(await readFile(src)).digest("hex").slice(0, 10);
  return { src, path: `/assets/${name}.${h}.${ext}` };
};
const cssAsset = await assetName("assets/site.css", "site", "css");
const jsAsset = await assetName("assets/site.js", "site", "js");
const CSS = cssAsset.path, JS = jsAsset.path;
function layout({ title, description = site.description, path, image, body, jsonld = [], bodyClass = "" }) {
  const full = title === site.name ? title : `${title} · ${site.short_name}`;
  const img = image && have(image) ? abs(image) : abs("/og.png");
  const nav = site.menu.map((m) => {
    const here = m.url === path || (m.url !== "/" && path.startsWith(m.url));
    const ext = /^https?:/.test(m.url);
    return `<li><a href="${m.url}"${here ? ' aria-current="page"' : ""}${m.button ? ' class="btn small"' : ""}${ext ? ' rel="noopener"' : ""}>${esc(m.label)}</a></li>`;
  }).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${abs(path)}">
<meta name="theme-color" content="#0e0e10">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(path)}">
<meta property="og:image" content="${img}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/rss+xml" title="${esc(site.short_name)} news" href="/news/feed.xml">
<link rel="alternate" type="text/calendar" title="${esc(site.short_name)} shows" href="/calendar.ics">
<link rel="stylesheet" href="${CSS}">
<script src="${JS}" defer></script>
${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n")}
<script type="speculationrules">{"prerender":[{"where":{"href_matches":"/*"},"eagerness":"moderate"}]}</script>
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="brand" href="/"><img src="/logo-mark.svg" alt="" width="40" height="40"><span><b>${esc(site.name)}</b><small>${esc(site.tagline)}</small></span></a>
  <details class="menu"><summary aria-label="Menu"><span></span></summary><nav aria-label="Main"><ul>${nav}</ul></nav></details>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="wrap cols">
    <div><p class="brand-foot"><b>${esc(site.name)}</b><br>${esc(site.troupe)}, the oldest Thespian troupe in Alaska</p>
    <p><a href="${site.award.url}" rel="noopener">${esc(site.award.text)}</a></p></div>
    <div><p><b>${esc(site.venue.name)}</b><br>${esc(site.venue.street)}<br>${esc(site.venue.city)}, ${esc(site.venue.region)} ${esc(site.venue.postal)}</p>
    <p><a href="${mapUrl()}" rel="noopener">Map and directions</a></p></div>
    <div><ul class="plain"><li><a href="/tickets/">Tickets</a></li><li><a href="/calendar/">Calendar</a></li><li><a href="/past-shows/">Past shows</a></li><li><a href="/news/">News</a></li><li><a href="${site.facebook}" rel="noopener">Facebook group</a></li><li><a href="${site.donate_url}" rel="noopener">Donate</a></li></ul></div>
  </div>
  <p class="wrap fine">Copyright © West High Theatre ${new Date().getFullYear()}</p>
</footer>
</body>
</html>
`;
}
const mapUrl = () => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.venue.name}, ${site.venue.street}, ${site.venue.city}, ${site.venue.region} ${site.venue.postal}`)}`;
const heading = (ghost, h, level = 2) => `<div class="heading"><p class="ghost" aria-hidden="true">${esc(ghost)}</p><p class="kicker">${esc(ghost)}</p><h${level}>${h}</h${level}></div>`;

const place = () => ({
  "@type": "Place", name: site.venue.name,
  address: { "@type": "PostalAddress", streetAddress: site.venue.street, addressLocality: site.venue.city, addressRegion: site.venue.region, postalCode: String(site.venue.postal), addressCountry: site.venue.country },
});
const org = () => ({ "@type": "PerformingGroup", name: site.name, url: site.url, sameAs: [site.facebook] });

function eventsLd(s) {
  return s.perfs.map((p) => ({
    "@context": "https://schema.org",
    "@type": s.camp ? "Event" : "TheaterEvent",
    name: s.title,
    description: plain(s.summary || s.body.split("\n\n")[0]),
    startDate: p.startIso, endDate: iso(p.date, fmt(p.end, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })),
    eventStatus: p.cancelled ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: place(), image: [abs(have(s.poster) ? s.poster : "/og.png")],
    url: abs(s.url), organizer: org(), performer: org(),
    offers: { "@type": "Offer", url: s.tickets, availability: p.sold_out ? "https://schema.org/SoldOut" : "https://schema.org/InStock", validFrom: `${String(s.perfs[0].date)}T00:00:00${offset(s.perfs[0].date)}`.replace(/^(\d{4})/, (y) => y) },
  }));
}

function googleCal(s, p) {
  const q = new URLSearchParams({ action: "TEMPLATE", text: `${s.title} at West High`, dates: `${icsStamp(p.start)}/${icsStamp(p.end)}`, location: `${site.venue.name}, ${site.venue.street}, ${site.venue.city}, ${site.venue.region} ${site.venue.postal}`, details: `${plain(s.summary || "")}\n\nTickets: ${s.tickets}\n${abs(s.url)}` });
  return `https://calendar.google.com/calendar/render?${q}`;
}

function perfRow(s, p, { withShow = false } = {}) {
  const label = s.camp ? `${clock(p.start)}–${clock(p.end)}` : clock(p.start);
  const nowMs = Date.now();
  return `<li class="perf${p.sold_out ? " sold" : ""}" data-start="${p.start.getTime()}" data-end="${p.end.getTime()}">
  <time class="cal" datetime="${p.startIso}"><span>${fmt(p.start, { month: "short" })}</span><b>${fmt(p.start, { day: "numeric" })}</b><span>${fmt(p.start, { weekday: "short" })}</span></time>
  <div class="perf-info">${withShow ? `<a class="perf-show" href="${s.url}">${esc(s.title)}</a>` : ""}<span class="perf-time">${dayName(p.start)} at ${label}</span>${p.note ? `<span class="tag">${esc(p.note)}</span>` : ""}<span class="tag live" hidden></span></div>
  <div class="perf-actions">
    ${p.sold_out ? `<span class="tag">Sold out</span>` : `<a class="btn small buy" href="${s.tickets}" rel="noopener">${esc(s.tickets_label || "Tickets")}</a>`}
    <details class="addcal"><summary>Add to calendar</summary><div><a href="${googleCal(s, p)}" rel="noopener">Google Calendar</a><a href="${s.url}calendar.ics">Apple or Outlook (.ics)</a></div></details>
  </div>
</li>`;
}

function card(s, { vt = true } = {}) {
  return `<a class="card" href="${s.url}">
  ${picture(s.poster, s.poster_alt || s.title, { cls: "poster", sizes: "(max-width: 600px) 50vw, 300px", show: s, vt: vt ? `poster-${s.slug}` : null })}
  <span class="card-text"><b>${esc(s.title)}</b><small>${esc(s.when)}</small></span>
</a>`;
}

// ---------- pages ----------
const out = new Map(); // path -> html or Buffer/string for other files

function page(path, opts) { out.set(path, layout({ ...opts, path })); }

// Home
{
  const n = next;
  const firstUp = n?.perfs.find((p) => p.end >= todayAK) || n?.perfs[0];
  const hero = n ? `<section class="hero" style="--a:${(n.colors || [])[0] || "#222"};--b:${(n.colors || [])[1] || "#f7941d"}">
  <div class="hero-media">${picture(n.hero || n.poster, n.poster_alt || n.title, { cls: "hero-img", eager: true, show: n })}</div>
  <div class="hero-text wrap">
    <p class="eyebrow">${n.upcoming ? "Our next event" : "Most recent"}</p>
    <h1>${esc(n.title)}</h1>
    <p class="hero-when">${esc(n.when)} · ${esc(site.venue.name)}</p>
    ${firstUp && n.upcoming ? `<div class="countdown" data-countdown="${firstUp.start.getTime()}" aria-live="off"><span><b data-d>–</b>Days</span><span><b data-h>–</b>Hrs</span><span><b data-m>–</b>Mins</span><span><b data-s>–</b>Secs</span></div>` : ""}
    <p class="actions">${n.upcoming ? `<a class="btn" href="${n.tickets}" rel="noopener">Buy Tickets Now!</a>` : ""}<a class="btn ghost-btn" href="${n.url}">Learn More</a></p>
  </div>
</section>` : "";
  const latest = news.slice(0, 3).map((x) => `<article class="post"><h3><a href="${x.url}">${esc(x.title)}</a></h3><p>${esc(plain(x.body.split("\n\n")[0]))}</p><time datetime="${x.date}">${longDate(new Date(x.date + "T12:00:00Z"))}</time></article>`).join("");
  const body = `${hero}
<section class="band"><div class="wrap">${heading("Our Season", esc(seasonName.replace(/-(\d\d)$/, "–20$1")))}
  <div class="grid cards">${season.map((s) => card(s)).join("")}</div>
  <p class="center"><a class="btn ghost-btn" href="/season/">The full season</a> <a class="btn ghost-btn" href="/calendar/">Calendar</a></p></div></section>
<section class="band alt"><div class="wrap">${heading("Latest Posts", "What's new with West High Theatre Club?")}<div class="grid posts">${latest}</div></div></section>
<section class="band"><div class="wrap narrow prose">${md(pages.home?.body || "")}</div></section>
<section class="band alt"><div class="wrap">${heading("Past Shows", "Check out our past shows!")}
  <div class="strip">${past.slice(0, 8).map((s) => card(s, { vt: false })).join("")}</div>
  <p class="center"><a class="btn ghost-btn" href="/past-shows/">West Theater Archive</a></p></div></section>`;
  page("/", {
    title: site.name, image: next?.hero || next?.poster, body, bodyClass: "home",
    jsonld: [{ "@context": "https://schema.org", ...org(), description: site.description, location: place() }, ...upcoming.flatMap(eventsLd)],
  });
}

// Show pages
for (const s of shows) {
  const perfs = s.perfs.length ? `<section class="block" id="dates"><h2>${s.camp ? "Date" : "Performances"}</h2><ul class="perfs">${s.perfs.map((p) => perfRow(s, p)).join("")}</ul>
    ${s.upcoming ? `<ul class="notes">${(site.ticket_notes || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}</section>` : "";
  const facts = [
    s.kind && ["Type", s.kind], s.by && ["By", s.by], s.based_on && ["Based on", s.based_on],
    s.runtime && ["Running time", `About ${s.runtime} minutes${s.intermission === false ? ", no intermission" : ""}`],
    s.audience && ["Audience", s.audience], s.perfs.length && ["Where", `${site.venue.name}`],
  ].filter(Boolean);
  const gallery = (s.gallery || []).filter((g) => have(g));
  (s.gallery || []).filter((g) => !have(g)).forEach((g) => warnings.push(`missing image: ${g}`));
  const folder = join("public/media/shows", s.slug);
  if (existsSync(folder)) for (const f of (await readdir(folder)).sort()) if (/\.(jpe?g|png|webp)$/i.test(f) && !f.includes(".thumb.")) gallery.push(`/media/shows/${s.slug}/${f}`);
  const galleryHtml = gallery.length ? `<section class="block" id="photos"><h2>Photos</h2><div class="gallery">${gallery.map((g, i) => `<a href="${g}" class="shot" data-i="${i}">${picture(have(thumbOf(g)) ? thumbOf(g) : g, `${s.title} photo ${i + 1}`, { sizes: "(max-width: 600px) 50vw, 25vw" })}</a>`).join("")}</div></section>` : "";
  const body = `<article class="show">
<header class="show-head" style="--a:${(s.colors || [])[0] || "#222"};--b:${(s.colors || [])[1] || "#f7941d"}">
  <div class="wrap show-grid">
    ${picture(s.poster, s.poster_alt || s.title, { cls: "poster big", eager: true, sizes: "(max-width: 700px) 80vw, 420px", show: s, vt: `poster-${s.slug}` })}
    <div>
      <p class="eyebrow">${esc(s.kind || "")}${s.season ? ` · ${esc(s.season.replace(/-(\d\d)$/, "–20$1"))} season` : ""}</p>
      <h1>${esc(s.title)}</h1>
      <p class="hero-when">${esc(s.when)}${s.perfs.length ? ` · ${esc(site.venue.name)}` : ""}</p>
      ${s.summary ? `<p class="lede">${inline(esc(s.summary))}</p>` : ""}
      <p class="actions">${s.upcoming ? `<a class="btn" href="${s.tickets}" rel="noopener">${s.camp ? "Register" : "Buy Tickets"}</a><a class="btn ghost-btn" href="#dates">Dates and times</a>` : ""}<button class="btn ghost-btn" type="button" data-share="${abs(s.url)}" data-title="${esc(s.title)}">Share</button></p>
    </div>
  </div>
</header>
<div class="wrap show-body">
  <div class="prose">${md(s.body)}${s.accolade ? `<p class="accolade">${s.accolade_url ? `<a href="${s.accolade_url}" rel="noopener">${esc(s.accolade)}</a>` : esc(s.accolade)}</p>` : ""}</div>
  <aside class="facts">${facts.length ? `<dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}${s.license ? `<p class="license">${esc(s.license)}</p>` : ""}</aside>
</div>
<div class="wrap">${perfs}${galleryHtml}</div>
</article>
<dialog class="lightbox" aria-label="Photos"><button class="lb-close" type="button" aria-label="Close">×</button><div class="lb-track"></div><button class="lb-prev" type="button" aria-label="Previous photo">‹</button><button class="lb-next" type="button" aria-label="Next photo">›</button></dialog>`;
  page(s.url, { title: s.title, description: plain(s.summary || s.body.split("\n\n")[0]) || `${s.title} at ${site.name}`, image: s.poster, body, jsonld: eventsLd(s) });
  if (s.perfs.length) out.set(`${s.url}calendar.ics`, ics(s.perfs.map((p) => [s, p]), `${s.title} · West High Theatre`));
}

// Season
{
  const body = `<section class="band"><div class="wrap">${heading("Our Season", esc(seasonName.replace(/-(\d\d)$/, "–20$1")), 1)}
  <p class="center muted">All performances are at the ${esc(site.venue.name)}. ${(site.ticket_notes || []).map(esc).join(" ")}</p>
  <ol class="timeline">${season.map((s) => `<li class="tl-item">${card(s)}<div class="tl-text"><p class="eyebrow">${esc(s.kind || "")}</p><h2><a href="${s.url}">${esc(s.title)}</a></h2><p class="hero-when">${esc(s.when)}</p><p>${inline(esc(s.summary || ""))}</p>${s.by ? `<p class="muted">${esc(s.by)}</p>` : ""}<p class="actions">${s.upcoming ? `<a class="btn small" href="${s.tickets}" rel="noopener">${s.camp ? "Register" : "Tickets"}</a>` : '<span class="tag">Done</span>'}<a class="btn small ghost-btn" href="${s.url}">Details</a></p></div></li>`).join("")}</ol></div></section>`;
  page("/season/", { title: `Our Season ${seasonName}`, description: `The ${seasonName} season at West High Theatre: ${season.map((s) => s.title).join(", ")}.`, body, jsonld: season.filter((s) => s.upcoming).flatMap(eventsLd) });
}

// Tickets
{
  const rows = upcoming.flatMap((s) => s.perfs.filter((p) => p.end >= todayAK).map((p) => perfRow(s, p, { withShow: true })));
  const body = `<section class="band"><div class="wrap narrow">${heading("Tickets", "Get your seats", 1)}
  ${rows.length ? `<ul class="perfs">${rows.join("")}</ul>` : `<p class="center">Tickets for our next show go on sale soon. Check <a href="/season/">Our Season</a>.</p>`}
  <ul class="notes">${(site.ticket_notes || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
  <div class="panel"><h2>Getting here</h2><p><b>${esc(site.venue.name)}</b>, ${esc(site.venue.also_known_as || "")}<br>${esc(site.venue.street)}, ${esc(site.venue.city)}, ${esc(site.venue.region)} ${esc(site.venue.postal)}</p><p><a class="btn small ghost-btn" href="${mapUrl()}" rel="noopener">Map and directions</a></p></div>
  <div class="panel"><h2>Support student theatre</h2><p>Every gift to the Booster Club goes to sets, costumes, lights and student opportunities.</p><p><a class="btn small" href="${site.donate_url}" rel="noopener">Donate</a></p></div>
  <p class="center"><a href="${site.tickets_url}" rel="noopener">See everything on our ticketing site</a></p></div></section>`;
  page("/tickets/", { title: "Tickets", description: `Buy tickets for West High Theatre shows at the ${site.venue.name}.`, body, jsonld: upcoming.flatMap(eventsLd) });
}

// Calendar
{
  const items = upcoming.flatMap((s) => s.perfs.filter((p) => p.end >= todayAK).map((p) => [s, p]));
  const byMonth = Map.groupBy ? Map.groupBy(items, ([, p]) => fmt(p.start, { month: "long", year: "numeric" })) : new Map();
  const gcal = `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(site.google_calendar_id)}&ctz=${encodeURIComponent(TZ)}`;
  const feed = abs("/calendar.ics").replace(/^https?:/, "webcal:");
  const body = `<section class="band"><div class="wrap narrow">${heading("Schedule", "Calendar", 1)}
  <div class="subscribe"><p>Get every show and camp in your own calendar. It updates by itself when dates change.</p>
  <p class="actions"><a class="btn small" href="${feed}">Subscribe (Apple, Outlook)</a><a class="btn small ghost-btn" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed)}" rel="noopener">Add to Google Calendar</a></p></div>
  ${[...byMonth].map(([m, list]) => `<h2 class="month">${m}</h2><ul class="perfs">${list.map(([s, p]) => perfRow(s, p, { withShow: true })).join("")}</ul>`).join("") || "<p>No upcoming events yet.</p>"}
  <div class="panel"><h2>Rehearsal calendar</h2><p>Cast and crew: rehearsals and calls live on the program's Google Calendar.</p>
  <p class="actions"><button class="btn small ghost-btn" type="button" data-embed="${esc(gcal)}">Show it here</button><a class="btn small ghost-btn" href="${esc(gcal)}" rel="noopener">Open in Google Calendar</a></p><div class="embed-slot"></div></div>
  </div></section>`;
  page("/calendar/", { title: "Calendar", description: "Every West High Theatre performance and camp, with a calendar you can subscribe to.", body });
  out.set("/calendar.ics", ics(shows.flatMap((s) => s.perfs.map((p) => [s, p])), "West High Theatre"));
}

// Simple pages
for (const slug of ["auditions", "parents"]) {
  const p = pages[slug];
  if (!p) continue;
  const title = p.title;
  const body = `<section class="band"><div class="wrap narrow">${heading(slug === "parents" ? "Parents" : "Audition", esc(title), 1)}<div class="prose">${md(p.body)}</div></div></section>`;
  page(`/${slug}/`, { title, description: p.description, body });
}

// Past shows
{
  const years = [...new Set(past.map((s) => s.year))];
  const body = `<section class="band"><div class="wrap">${heading("Past Shows", "West Theater Archive", 1)}
  ${years.map((y) => `<h2 class="month">${y}</h2><div class="grid cards">${past.filter((s) => s.year === y).map((s) => card(s)).join("")}</div>`).join("")}</div></section>`;
  page("/past-shows/", { title: "West Theater Archive", description: "Past productions at West High Theatre, with photos.", body });
}

// News
{
  const list = news.map((x) => `<article class="post"><h2><a href="${x.url}">${esc(x.title)}</a></h2><time datetime="${x.date}">${longDate(new Date(x.date + "T12:00:00Z"))}</time><p>${esc(plain(x.body.split("\n\n")[0]))}</p></article>`).join("");
  page("/news/", { title: "News", body: `<section class="band"><div class="wrap narrow">${heading("Latest Posts", "What's new with West High Theatre Club?", 1)}<div class="posts stack-posts">${list}</div></div></section>` });
  for (const x of news) {
    page(x.url, { title: x.title, description: plain(x.body.split("\n\n")[0]), image: x.image, body: `<article class="band"><div class="wrap narrow prose"><p class="eyebrow"><time datetime="${x.date}">${longDate(new Date(x.date + "T12:00:00Z"))}</time></p><h1>${esc(x.title)}</h1>${md(x.body)}<p><a href="/news/">All news</a></p></div></article>` });
  }
  out.set("/news/feed.xml", `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>${esc(site.name)}</title><link>${site.url}</link><description>${esc(site.description)}</description>
${news.map((x) => `<item><title>${esc(x.title)}</title><link>${abs(x.url)}</link><guid>${abs(x.url)}</guid><pubDate>${new Date(x.date + "T12:00:00Z").toUTCString()}</pubDate><description>${esc(markdown(x.body))}</description></item>`).join("\n")}
</channel></rss>`);
}

// 404
page("/404.html", { title: "Page not found", body: `<section class="band"><div class="wrap narrow center">${heading("Oops", "That page isn't on the program", 1)}<p>It may have moved when the site was rebuilt.</p><p class="actions center"><a class="btn" href="/">Home</a><a class="btn ghost-btn" href="/season/">Our Season</a></p></div></section>` });

// ---------- calendars, feeds, redirects ----------
function ics(items, name) {
  const fold = (l) => l.match(/.{1,73}/g).join("\r\n ");
  const t = (s) => String(s).replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const now = icsStamp(new Date());
  const ev = items.map(([s, p]) => [
    "BEGIN:VEVENT", `UID:${s.slug}-${p.date}-${(p.time || "1900").replace(":", "")}@westdrama.org`, `DTSTAMP:${now}`,
    `DTSTART:${icsStamp(p.start)}`, `DTEND:${icsStamp(p.end)}`, `SUMMARY:${t(s.title)}${p.note ? t(` (${p.note})`) : ""}`,
    `LOCATION:${t(`${site.venue.name}, ${site.venue.street}, ${site.venue.city}, ${site.venue.region} ${site.venue.postal}`)}`,
    `DESCRIPTION:${t(`${plain(s.summary || "")}\nTickets: ${s.tickets}`)}`, `URL:${abs(s.url)}`, "END:VEVENT",
  ].map(fold).join("\r\n"));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//West High Theatre//westdrama.org//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${t(name)}`, `X-WR-TIMEZONE:${TZ}`, ...ev, "END:VCALENDAR", ""].join("\r\n");
}

const redirects = {};
for (const x of [...shows, ...news, ...Object.values(pages)]) if (x.old_url) redirects[x.old_url] = x.url || `/${x.slug}/`;
Object.assign(redirects, { "/?page_id=104": "/season/", "/?page_id=991": "/past-shows/", "/?page_id=46": "/auditions/", "/?page_id=264": "/parents/" });
out.set("/redirects.json", JSON.stringify(redirects, null, 1));

const urls = [...out.keys()].filter((p) => p.endsWith("/") && p !== "/404.html");
out.set("/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${abs(u)}</loc></url>`).join("\n")}\n</urlset>\n`);
out.set("/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${abs("/sitemap.xml")}\n`);
out.set("/manifest.webmanifest", JSON.stringify({ name: site.name, short_name: site.short_name, start_url: "/", display: "standalone", background_color: "#0e0e10", theme_color: "#0e0e10", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" }] }, null, 1));

// ---------- write ----------
await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp("public", DIST, { recursive: true });
await mkdir(join(DIST, "assets"), { recursive: true });
for (const a of [cssAsset, jsAsset]) await cp(a.src, join(DIST, a.path));

for (const [p, v] of out) {
  const file = p.endsWith("/") ? join(DIST, p, "index.html") : join(DIST, p);
  await mkdir(dirname(file), { recursive: true });
  let data = v;
  if (PREVIEW && /\.html$/.test(file)) data = relativize(v, p);
  await writeFile(file, data);
}

// For PREVIEW: turn /path links into relative ones that work from a folder of files.
function relativize(html, pagePath) {
  const from = pagePath.endsWith("/") ? pagePath : posix.dirname(pagePath) + "/";
  const rel = (to) => {
    const [path, hash = ""] = to.split("#");
    let r = posix.relative(from, path) || ".";
    if (path.endsWith("/")) r = (r === "." ? "" : r + "/") + "index.html";
    return r + (hash ? "#" + hash : "");
  };
  return html
    .replace(/(href|src)="(\/(?!\/)[^"]*)"/g, (_, a, u) => `${a}="${rel(u)}"`)
    .replace(/srcset="([^"]+)"/g, (_, s) => `srcset="${s.split(", ").map((x) => x.startsWith("/") ? rel(x.split(" ")[0]) + " " + x.split(" ")[1] : x).join(", ")}"`)
    .replace(/<script type="speculationrules">[^<]*<\/script>\n?/, "")
    .replace("</title>", '</title>\n<meta name="claude:search" content="A preview of the rebuilt West Anchorage High School Theatre website: a dark, poster-led theatre site with the upcoming show, season, tickets, calendar, auditions, parents and past shows. Similar to a theatre company or school drama program website.">');
}

const unique = [...new Set(warnings)];
console.log(`Built ${[...out.keys()].length} files into ${DIST}/ (${shows.length} shows, ${news.length} posts)${PREVIEW ? " [preview links]" : ""}`);
if (unique.length) console.log(`${unique.length} image(s) not in public/ yet (a drawn poster is shown instead). Run the photo import, see README.\n  ` + unique.slice(0, 5).join("\n  ") + (unique.length > 5 ? "\n  …" : ""));
