# purl-site

The public website for **Purl**, a knitting and crochet companion app. Served by
GitHub Pages at **https://jadedoyle.github.io/purl-site/**.

Everything public lives here and links to everything else: a landing page, the
user guide, support, privacy, terms, changelog, roadmap, a press kit, and a
feedback redirect. The site is bilingual: English at the root, Norwegian under
`/no/`. Only the feedback form itself lives off-site (it is a Google Form, by
design anonymous).

## How it is built

One generator, `build-site.mjs`, produces every page from a single shared shell
(header nav + language toggle + full-sitemap footer + favicon + Open Graph
card), so nothing drifts:

| Page | English | Norwegian | Source |
| --- | --- | --- | --- |
| Landing | `/` | `/no/` | `build-site.mjs` |
| User guide | `/guide/` | (English) | `../Purl/user-guide/*.md` |
| Support | `/support/` | `/no/support/` | `build-site.mjs` |
| Privacy | `/privacy/` | `/no/privacy/` | `../Purl/docs/legal/privacy-policy(.no).md` |
| Terms | `/terms/` | `/no/terms/` | `../Purl/docs/legal/terms(.no).md` |
| What's new | `/changelog/` | (English) | app data: `ChangelogScreen.tsx` `RELEASES` |
| Roadmap | `/roadmap/` | (English) | app data: `RoadmapScreen.tsx` `DONE`/`NEXT`/`LATER` |
| Press kit | `/press/` | `/no/press/` | `build-site.mjs` + `../Purl/docs/release/screenshots` |
| Send feedback | `/feedback/` | `/no/feedback/` | redirect to the Google Form |
| Purl Professional, unlisted | `/professional/` | `/no/professional/` | `build-site.mjs` + `pro/` (noindex, out of the sitemap, no link from any other page; `pro/README.md`) |

The guide, changelog and roadmap are English only, matching the app (the app's
changelog and roadmap data are English strings, and the written guide is English
for now with a Norwegian version queued). Both languages link to those shared
pages.

The changelog and roadmap are read straight out of the app's own source, so the
website is always in step with the app with no copy to keep in sync. The favicon
and the 1200x630 Open Graph image are rasterised from `logo.png` at build time.

The **Purl app repo must be a sibling** of this one (`../Purl`), since the guide,
legal text, changelog and roadmap all come from there.

### Build

```
npm ci
npm run build
```

Generated HTML and images are committed; `node_modules` is not. Re-run
`npm run build` and commit whenever any source changes (guide, legal text, or a
new app release), then push so GitHub Pages redeploys. Or let CI do it (below).

Style rules, matching the app: no em dashes and no emojis in any output. The
Norwegian legal text (`*.no.md`) is a first pass, pending a review by Helene.

### Store ratings

The landing shows one rating badge per store, each with that store's own
figure, from `data/store-ratings.json`. Every build reads the App Store figure
for Norway from Apple's public lookup and writes it there only when it moves;
a failed read keeps the last good value. Google Play has no public rating API:
copy what the Play listing shows into the `play` block by hand, with the date.
While Play shows no rating, `rating` stays `null` and that badge is left out.
A store needs `minCount` ratings for a badge. Below `countMin` (50) the badge
shows the stars and the score but not the count; the count appears by itself
once the store passes it.
The badge words are `store.rating` in the Purl repo's `docs/site/copy.json`.

## Staging, before a push

`npm run staging` (with `PURL_DIR` at the Purl checkout) builds the site from
this checkout's HEAD against Purl's local `main`, so everything waiting for a
push is in, and serves it at https://editor.hbc3.no/preview/staging/ behind the
editor's login (ruling 936, 2026-12-11). It is never indexed: the login, a
noindex header and meta tag on every page, and a robots.txt that refuses all.
A thin "Staging" banner and badge mark every page, and the visit counter is
left out. Run it after every held change, then send the link with the go
question. `staging.mjs` says how it works; `--no-upload` stops before the
upload. The Professional web demo does not run there (its bundle keeps root
paths).

## Automatic deploy (GitHub Actions)

`.github/workflows/deploy.yml` rebuilds the site and commits the regenerated
pages to `main`, which Pages then serves. It runs on a manual button
(Actions -> Build and deploy site -> Run workflow), on pushes that touch the
generator/stylesheet/logo here, on an **hourly** backstop, and on a
`content-updated` dispatch from the Purl repo (for instant publishing). It sets
`SKIP_ICONS=1` so it only rebuilds HTML and keeps the committed raster icons
(the OG image is font-rendered and would otherwise churn on a Linux runner).

**One-time setup (required, because the content repo is private):**

1. Create a **fine-grained PAT** on github.com (Settings -> Developer settings
   -> Fine-grained tokens) scoped to **only `JadeDoyle/Purl`**, permission
   **Contents: Read-only**. Give it an expiry.
2. In this repo: Settings -> Secrets and variables -> Actions -> New repository
   secret, name **`PURL_READ_TOKEN`**, paste the PAT. This lets the public site
   build read the private app repo.

That alone gives hourly auto-deploy plus the manual button. To make merges
publish **instantly** instead of within the hour, also set up the dispatch from
the Purl repo (its `.github/workflows/deploy-site.yml`): create a second
fine-grained PAT scoped to **only `JadeDoyle/purl-site`** with **Contents:
Read and write**, and add it in the **Purl** repo as the secret
**`SITE_DISPATCH_TOKEN`**. Then a content merge on Purl's `main` pings this
workflow immediately. (Until that secret exists, Purl's workflow runs green and
skips; you can drop the hourly `schedule:` line here once the dispatch is live.)

The app is never deployed by CI: app content (strings, glossary, catalogue)
reaches devices by OTA, which stays manual (`npm run ota:publish` on the dev
box). See `../Purl/BUILD.md`.

## The base URL is one knob

The site currently lives under a `/purl-site/` subpath. Everything is generated
relative to two constants at the top of `build-site.mjs`:

```
const ORIGIN = 'https://jadedoyle.github.io';
const BASE   = '/purl-site';   // set to '' when root-served under an org
```

If the site later moves to its own `purl-app` GitHub org (a repo named
`purl-app.github.io`, served at the root), the move is: create the org, transfer
this repo in, rename it to `purl-app.github.io`, point Pages at `main`/root, then
set `ORIGIN = 'https://purl-app.github.io'` and `BASE = ''`, rebuild, and commit.
Also update, at that point: the app's `GUIDE_URL` in
`../Purl/src/screens/MoreScreen.tsx`, the URLs in
`../Purl/docs/release/play-store-listing.md`, the maintainer-note and cross-link
URLs in the four legal Markdown files, and the Play Console privacy URL. The old
`jadedoyle.github.io/purl-site/` Pages URL stops resolving on transfer, so ship
an app OTA carrying the new guide URL around the same time.
