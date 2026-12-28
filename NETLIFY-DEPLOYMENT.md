# Netlify deployment (no Cloudflare login required)

Deploy this branch as a new Netlify project first. The existing GitHub Pages production site stays live until the deployment is verified. Netlify's free credit-based plan includes functions and Blob storage; usage limits apply.

The build packages only the public frontend. The existing API contract is retained; a separate persistent Blob store replaces the Cloudflare Durable Object. Conditional ETag writes protect concurrent updates; uploaded files use a separate store. No password or access token belongs in the repository.

1. Import this repository into Netlify, selecting this branch and keeping the detected netlify.toml settings.
2. Set APP_ORIGIN to the exact HTTPS Netlify production URL (no trailing slash).
3. Generate a new studio password hash with `node server/password.mjs`. Store only the resulting hash in Netlify's serverless function environment as ADMIN_PASSWORD_HASH. Do not use a production password in code, chat, or GitHub.
4. Leave COUNT_VIEWS=false until cutover. Verify /api/health, public posts, authenticated studio, draft privacy, upload and persistence.
5. Before switching emmiti.in, import fresh published content and authorized legacy suggestions if available. Existing suggestions may require an authorized export; do not discard them. Refresh legacy metrics from the read-only endpoint.
6. Once tested, configure the domain with Netlify and update the DNS registrar. Keep the GitHub Pages rollback target. Set APP_ORIGIN=https://emmiti.in and COUNT_VIEWS=true, then redeploy. Do not change DNS before verifying the replacement.
7. Local adapter checks: `node --test tests/netlify.test.mjs`.

Storage uses a single versioned journal record for editorial state and rate/session maps. This is appropriate for the current small journal, not a high-traffic multi-tenant system. If volume grows, migrate to a transactional relational database. Legacy counter remains read-only in the new admin metrics refresh. Old private suggestions are not migrated until an authorized export is available.
