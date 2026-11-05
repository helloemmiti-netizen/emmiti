# Emmiti — local redesign preview

This is a separate checkout of `helloemmiti-netizen/emmiti`, on branch `preview/paper-tickets-studio`. The redesign is prepared for a separate release branch. The live GitHub Pages branch stays unchanged until backend hosting and a complete cutover are ready.

## Open the preview

Requires Node.js 22 or newer. No package installation is needed.

```sh
npm run preview
```

- Homepage: http://127.0.0.1:4317/
- Studio: http://127.0.0.1:4317/studio
- Open **local studio** to review the administration interface. This is a loopback-only preview session, not production login.
- The local studio can save drafts, upload images, edit settings, and publish to this local copy. It cannot publish to GitHub, the existing Worker, or Letterboxd.
- Data persists in `.local/data.json`; uploads persist in `.local/uploads/`. Both are excluded from Git and inaccessible through the static-file server. Keep them if you want to retain your preview edits.

The public pages need this server. Do not upload the new HTML alone to GitHub Pages: the authenticated admin and public data endpoints require a backend.

## What is implemented

- Small, uniform coffee-paper tickets with monochrome posters, punch holes, serial stubs and perforation details.
- Original SAINMA hero and larger moving, perforated film rails; 35 posters, curated ordering with a different starting point each visit.
- 48 neon cinema shapes and the original flying-dot fireworks that burst into coloured sparks. The animation control pauses all motion; fireworks are omitted on reading pages and for reduced-motion preferences.
- Home, Craft, Life, About, search, post-reading pages and a working suggestion form.
- Phone layouts, normal document scrolling, light/dark themes, motion controls, font sizing, reading progress, focus mode and sharing.
- A combined posts-and-metrics dashboard with the original real view counters imported read-only.
- Separate article and ticket titles; editor, autosave, private drafts for already-published articles, optimistic version checks, full reading preview, poster selection and image uploads.
- Poster rotation management, appearance controls, About/social settings, and reviewed/unreviewed reader suggestions.
- Manual Letterboxd copy/open workflow, optional separate review text, spoiler reminder and saved review URL. No automatic cross-posting.
- Server-side production password verification and HttpOnly sessions, same-origin checks, CSRF tokens, login rate limiting, static-file allowlisting and atomic JSON persistence.

## Content and data preservation

`posts.json` is the untouched original public data file. `seed.json` adds the new presentation fields and movie images without changing original IDs, full titles, writing, excerpts, dates, tags or lenses. All six existing hash links remain valid. `#admin` redirects to the new studio.

The imported legacy metrics were fetched from the existing public `/all` endpoint. Totals exclude counters whose IDs do not correspond to published posts. **Refresh counts** reads the old counter; it never calls its hit endpoint. Local preview visits never increment counts. Production-mode view counts are stored separately from the legacy baseline, so refreshing that baseline does not erase newly collected counts.

Existing private reader suggestions were not accessed or imported. The new inbox currently contains only submissions made to this copy. Before a production cutover, obtain an authorized export of any private messages that must be retained.

## Production hosting and cutover

The existing repository is a static GitHub Pages site and does not contain the Cloudflare Worker's source or deployment configuration. The Node backend remains the local preview. Production targets the new `emmiti-studio` Cloudflare Worker with SQLite-backed Durable Object storage. The existing `emmiti-counter` Worker is preserved. Hostinger remains the domain registrar; no paid hosting plan has been purchased.

The Worker serves the same UI and API contract as the Node preview. Its database persists posts, private drafts, settings, poster ordering, suggestions, counters, sessions, login limits and uploaded image chunks. Synchronous SQL transactions reload the latest data before each mutation, so concurrent edits cannot overwrite each other. Session tokens and IP rate-limit keys are hashed in storage. No password is included in source.

```sh
npm ci
npm run test:worker
npm run deploy:worker
```

`wrangler.jsonc` initially targets a separate workers.dev URL with view counting disabled. Configure `ADMIN_PASSWORD_HASH` as a Cloudflare secret using the output of `node server/password.mjs`. A missing secret disables sign-in. Never deploy preview authentication. Public asset packaging uses an explicit allowlist; seed data, backend code, local files and secrets are not public assets.

Before custom-domain cutover, change `APP_ORIGIN` to `https://emmiti.in`, enable `COUNT_VIEWS`, add the verified domain routes, and re-run production checks. The Durable Object name and namespace must stay stable across deployments to retain data. Changing the bundled seed does not replace an already-initialized database. Export/migrate final content before launch, and preserve the existing GitHub Pages deployment and DNS records for rollback.

For a standalone Node deployment, the original server still requires an HTTPS `APP_ORIGIN`, `ADMIN_PASSWORD_HASH`, persistent `EMMITI_DATA_FILE` and upload directory, a reverse proxy, backups, and one app process. It is not suitable for ephemeral hosting.

At cutover, re-fetch the latest original posts and counts, reconcile any content edited since this snapshot, migrate authorized messages, set up server authentication, and test the production origin. Stop the old writer before importing the final baseline to avoid divergent data. Preserve the old deployment for rollback. The user authorized live deployment on 24 October 2026. GitHub write access was verified on 5 November 2026. The user chose to deploy the public site and new admin together after backend hosting is configured. Cloudflare and Hostinger dashboard access were verified on 5 November 2026. Hostinger holds the domain and DNS only; there is no active hosting plan. The Cloudflare Worker adapter is implemented and passes local runtime tests. Wrangler authorization, production password setup, legacy suggestion migration and live cutover remain pending. No additional design approval is required for the requested release.

## Validation

```sh
npm run check
npm test
npm run test:worker
```

The 14 Node checks and 9 Cloudflare runtime checks cover persistence across runtime restarts, concurrent edits, chunked Unicode data, durable uploads and sessions, source preservation, access checks, CSRF, private static files, draft/public separation, conflicting revisions, publication validation, preview count isolation, suggestions, uploads, settings persistence, safe rendering and production authentication.

Browser checks cover desktop and phone home/article views, search, focus reading, text sizing, the studio dashboard, editor, poster picker, draft saving, formatted reading preview and local publication. Writing tests use a separate temporary server/data file, not the deliverable's data.

## Assets

The original hero and poster collection are retained. Optimized WebP assets are in `assets/`. The phone hero is about 103 KB instead of the original 591 KB. Paper texture and neon line art are small code-native SVG/CSS effects. No generated mockup screenshots are used as real UI.

The existing assets lacked posters for three reviewed films. Small poster images for those films were sourced from their film pages:

- Sarvam Maya: https://en.wikipedia.org/wiki/Sarvam_Maya
- Euphoria: https://en.wikipedia.org/wiki/Euphoria_(2026_film)
- Sing Geetham: https://en.wikipedia.org/wiki/Sing_Geetham

The source URLs are also recorded on the corresponding assets in `seed.json`. The studio can replace any poster. Film search searches your stored collection; it is not a TMDB account integration.
