# westdrama.org, rebuilt (design-forward version)

> **This is the `design-forward` branch:** a second, bolder look for the same site. It uses the very same
> `content/` files as the faithful rebuild on the `new-site` branch, so either design can go live and
> edits to shows, news and pages carry over. Only `build.mjs` (the templates), `assets/site.css`,
> `assets/site.js`, `public/fonts/` and `public/media/placeholders/` differ.
>
> What's different here: a full-screen hero that opens with a curtain, the show title set huge in
> Abril Fatface over the show's own colours, a scrolling marquee, performances as tear-off ticket stubs,
> the season as a numbered playbill index with poster peeks, a ticket bar that follows you down a
> show page, a playbill "title page" for credits, posters that lean toward the pointer, and scroll reveals.
> All motion stops for people who turn on Reduce Motion.
>
> `public/media/placeholders/` holds stand-in poster art (an unchosen As You Like It poster idea) so the
> design can be judged with a picture. Delete a file there and the drawn poster comes back; a real
> `poster:` in the show's file always wins.

The West Anchorage High School Theatre website, rebuilt as a fast static site for Cloudflare.
Same pages, same menu, same words and look as the WordPress site, with more for people coming to shows.

- **No installs.** `node build.mjs` builds the whole site in well under a second. Node 18+ is all it needs.
- **Edit in plain files.** One Markdown file per show, news post or page, and one settings file.
- **Old links keep working.** `?page_id=…` and `?p=…` addresses (QR codes, Facebook posts) and `/wp-content/uploads/…` images redirect to the new pages.

## What's new compared with the WordPress site

| For audiences | For search and sharing | For whoever edits it |
|---|---|---|
| Next show up top with a live countdown and Buy Tickets | Event data on every performance, so Google can show dates and tickets in results | One file per show: dates, times, poster, credits, photos |
| Every performance listed with day, time, notes (Matinee, Closing night) and "Tonight", "This week" or "On now" tags | Share previews (poster, title, description) for Facebook, texts and Slack | Pages CMS editor: forms in the browser, no code (see below) |
| Add to Google, Apple or Outlook calendar, per performance | Sitemap, RSS feed for news, clean addresses like `/shows/2027-as-you-like-it/` | Past shows move to the archive by themselves after closing |
| Subscribe to the whole season as a calendar that updates itself | Small pages: one cached stylesheet and one small script, no WordPress plugins, no loading spinner | Drop photos in a folder and they become a gallery with a swipeable lightbox |
| Tickets page with every upcoming date, ticket notes, map and directions | Poster morphs from card to show page, and the next page loads ahead of the tap (Chrome, Edge, Safari) | Missing image? A drawn poster in the show's colours fills in, never a broken picture |
| Rehearsal calendar and YouTube videos load only when tapped | Accessible: skip link, focus outlines, alt text, reduced motion respected | Security headers and long-term caching set in `public/_headers` |

## Editing

| To change | Edit |
|---|---|
| Name, menu, ticket and donate links, venue, ticket notes | `content/site.yml` |
| A show or camp | `content/shows/<year>-<name>.md` |
| News | `content/news/<date>-<name>.md` |
| Home welcome text, Auditions, Parents | `content/pages/*.md` |
| Colours and type | `assets/site.css` (the variables at the top; fonts in `public/fonts/`) |

### Adding a show

Copy `content/shows/2027-as-you-like-it.md`, rename it, and change the lines at the top:

```yaml
---
title: As You Like It
kind: Musical
season: 2026-27
summary: One line that sells it.
by: Adapted by Shaina Taub and Laurie Woolery. Music and lyrics by Shaina Taub.
license: AS YOU LIKE IT is presented by arrangement with Concord Theatricals.
runtime: 90
audience: Appropriate for all audiences
tickets: https://westdrama.booktix.com/      # leave out to use the main ticket site
poster: /media/shows/2027-as-you-like-it/poster.jpg
colors: ["#1f5f3a", "#e8b04a"]               # used for the drawn poster and page glow
performances:
  - date: 2027-02-04
    time: "19:00"
  - date: 2027-02-06
    time: "14:00"
    note: Matinee
    sold_out: true
---
The story and anything else, in Markdown.
```

Photos: put them in `public/media/shows/<same name as the file>/` and they appear as the show's gallery.

### Editing in the browser (no code)

1. Small fixes: open the file on GitHub, press the pencil, edit, **Commit changes**. Cloudflare rebuilds in about a minute.
2. Forms for students: go to [pagescms.org](https://pagescms.org), sign in with GitHub, pick this repo. `.pages.yml` already describes the fields.

## Running it

```sh
node build.mjs              # builds into dist/
npx wrangler dev            # serves dist/ with the redirect worker at http://localhost:8787
PREVIEW=1 node build.mjs    # relative links, to open dist/index.html straight from disk
```

## Putting it on Cloudflare

1. Cloudflare dashboard > **Workers & Pages** > **Create** > **Import a repository** > `lykeabl/westdrama`.
2. Production branch: `new-site` (or `main` once this replaces the old organizer files). Build command: `node build.mjs`. Deploy command: `npx wrangler deploy`.
3. It goes live at `westdrama.<your-account>.workers.dev`. Every push redeploys.
4. When the domain is on Cloudflare (next section), uncomment the `routes` line in `wrangler.jsonc` and push, or add `westdrama.org` and `www.westdrama.org` under the Worker's **Settings > Domains & Routes**.

## Moving the domain to Cloudflare

Do these in order. The site never goes down: DNS moves first, then the new site, then the registration.

1. **Find the registrar and who owns it.** Look up westdrama.org at [lookup.icann.org](https://lookup.icann.org). If the Booster Club's account holds it, whoever has that login does the transfer steps.
2. **Add the site to Cloudflare (free plan).** Cloudflare dashboard > **Add a domain** > `westdrama.org`. It copies the current DNS records. Compare them with the list at the current registrar or WordPress host and keep every **MX**, **TXT** (SPF, DKIM, Google or Facebook verification) and **CNAME** you don't recognise. Leave the old **A** records pointing at WordPress for now.
3. **Switch nameservers.** At the current registrar, replace the nameservers with the two Cloudflare shows. Wait for Cloudflare to say **Active** (minutes to a day).
4. **Point the domain at the new site.** Add the custom domains (step 4 above). This replaces the old A records.
5. **Transfer the registration.** At the current registrar: turn off the transfer lock and get the **authorization (EPP) code**. The domain must be over 60 days past its last registration or transfer, and the owner's email must work. Then Cloudflare > **Domain Registration** > **Transfer Domains** > westdrama.org > enter the code > pay for one year (Cloudflare charges cost price and shows the total before you pay). Approve the email from the old registrar, or the transfer completes by itself in about 5 days. The expiry date moves out by a year.
6. **Keep WordPress for a month**, then cancel. Before cancelling: WordPress **Tools > Export**, and download `wp-content/uploads`.

## Bringing over photos from WordPress

The new site expects the old uploads at `public/media/wp/YYYY/MM/<file>`, the same paths as `/wp-content/uploads/`. Until they're there, drawn posters stand in. Any one of these works:

- **Easiest:** from the WordPress host's file manager or SFTP, download `wp-content/uploads/` and copy its contents into `public/media/wp/`.
- **From your Mac:** `node tools/import-wordpress.mjs` downloads every upload WordPress lists, plus the old page text into `import/wordpress/`.
- **From GitHub:** Actions > **Import from WordPress** > Run. On Dec 22, 2026 the old site's WordPress REST API answered GitHub's servers with "403 Forbidden", so this works only once that block is lifted in WordPress.

Big phone photos are fine: the GitHub importer shrinks them to 2000 px and makes thumbnails. If you copy them by hand, `mogrify -resize '2000x2000>' -quality 84 *.jpg` does the same.

## Things to check

- The old Season page lists As You Like It and the winter camp in February **2026**; the Home and Audition pages say **2027**. This site uses 2027 (Feb 4–6, 2027 confirmed).
- Ticket links all go to `westdrama.booktix.com`. If BookTix gives a direct link per show, add it as `tickets:` in that show's file.
- The Parents page uses wahstheatre@gmail.com for joining the Booster Club (the old page hid its contact address).
- Past shows have years but no dates or credits; add `performances:` or a story to any of them.

## How it's built

- `build.mjs`: reads `content/`, writes `dist/`. Templates are plain JavaScript template strings.
- `lib/yaml.mjs`, `lib/markdown.mjs`: small readers for the content files, so there's nothing to install.
- `worker.js`: the only code that runs on Cloudflare, and only for old WordPress addresses.
- `assets/site.css`, `assets/site.js`: one stylesheet and one small script, named by content hash so browsers cache them for a year.
