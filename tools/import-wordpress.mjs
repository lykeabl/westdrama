// Copies everything from the old WordPress site (westdrama.org) into this repo, so the
// new site keeps every poster, photo and document after the domain moves.
//
//   node tools/import-wordpress.mjs            (needs Node 18+, no installs)
//
// It reads WordPress's public REST API:
//   import/wordpress/pages.json, posts.json   the old page text, for reference
//   import/wordpress/media.json               every upload: where it was, where it is now, alt text
//   public/media/wp/YYYY/MM/<file>            the files themselves (skips ones already here)
// Run it again any time: it only downloads what's new.

import { mkdir, writeFile, access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const BASE = process.env.WP_BASE || "https://westdrama.org";
const OUT = "import/wordpress";
const MEDIA_DIR = "public/media/wp";
const MAX_BYTES = 24 * 1024 * 1024; // Cloudflare serves files up to 25 MiB

const exists = (p) => access(p).then(() => true, () => false);

async function getAll(type, fields) {
  const items = [];
  for (let page = 1; page < 100; page++) {
    const url = `${BASE}/wp-json/wp/v2/${type}?per_page=100&page=${page}&_fields=${fields}`;
    const res = await fetch(url, { headers: { "user-agent": "westdrama-site-importer" } });
    if (res.status === 400 && page > 1) break; // past the last page
    if (!res.ok) throw new Error(`${url} -> ${res.status}`);
    const batch = await res.json();
    items.push(...batch);
    const total = Number(res.headers.get("x-wp-totalpages") || 1);
    console.log(`${type}: page ${page}/${total} (${batch.length})`);
    if (page >= total) break;
  }
  return items;
}

await mkdir(OUT, { recursive: true });

for (const type of ["pages", "posts"]) {
  const items = await getAll(type, "id,slug,link,date,modified,title,excerpt,content,featured_media,parent,menu_order");
  const slim = items.map((p) => ({
    id: p.id, slug: p.slug, link: p.link, date: p.date, modified: p.modified,
    parent: p.parent, menu_order: p.menu_order, featured_media: p.featured_media,
    title: p.title?.rendered, excerpt: p.excerpt?.rendered, html: p.content?.rendered,
  }));
  await writeFile(join(OUT, `${type}.json`), JSON.stringify(slim, null, 1));
}

const media = await getAll("media", "id,date,slug,source_url,alt_text,caption,mime_type,post,media_details");
const manifest = [];
let got = 0, skipped = 0, failed = 0;
for (const m of media) {
  const src = m.source_url;
  const path = new URL(src).pathname.replace(/^\/wp-content\/uploads\//, "");
  const local = join(MEDIA_DIR, path);
  const entry = {
    id: m.id, url: src, local: "/" + local.replace(/^public\//, ""), mime: m.mime_type,
    alt: m.alt_text || "", caption: (m.caption?.rendered || "").replace(/<[^>]+>/g, "").trim(),
    parent: m.post, width: m.media_details?.width, height: m.media_details?.height,
  };
  manifest.push(entry);
  if (await exists(local)) { skipped++; continue; }
  try {
    const res = await fetch(src);
    if (!res.ok) throw new Error(res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) { console.warn(`too big, skipped: ${src}`); entry.skipped = "too big"; continue; }
    await mkdir(dirname(local), { recursive: true });
    await writeFile(local, buf);
    got++;
  } catch (e) {
    failed++; entry.failed = String(e.message || e); console.warn(`failed: ${src} (${entry.failed})`);
  }
}
await writeFile(join(OUT, "media.json"), JSON.stringify(manifest, null, 1));
console.log(`media: ${media.length} listed, ${got} downloaded, ${skipped} already here, ${failed} failed`);
