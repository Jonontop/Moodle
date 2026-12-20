# Cloudflare Workers deployment

The project now has two runtimes:

- `node server.mjs` remains available for the original local Node.js server.
- `src/index.js` is the Cloudflare Worker implementation used in production.

The Worker keeps the original Moodle proxy behavior, injects the existing files from
`wrapper/`, and moves shared chat persistence to D1 and chat attachments to R2.
The private-files feature in the browser remains in IndexedDB and does not need a
Cloudflare bucket.

## 1. Create Cloudflare resources

Run these commands from the repository root after installing dependencies:

```bash
npm install
npx wrangler login
npx wrangler d1 create vegova-moodle-wrapper
npx wrangler r2 bucket create vegova-moodle-wrapper-uploads
```

The D1 command prints a database ID. Copy that value into `wrangler.jsonc`,
replacing `REPLACE_WITH_D1_DATABASE_ID`.

## 2. Create the D1 schema

```bash
npm run db:remote
```

For local Worker development, apply it locally as well:

```bash
npm run db:local
```

## 3. Test locally

```bash
npm run dev:worker
```

Test Moodle sign-in, navigation, static client files, shared chat, and a chat
attachment before deploying. The original Node server can still be started with
`npm run dev`.

## 4. Deploy

```bash
npm run build
npm run deploy
```

## 5. Cloudflare Git integration

Use these build settings:

- Root directory: repository root
- Build command: `npm run build`
- Deploy command: `npm run deploy`

Create the D1 database and R2 bucket first, and replace the D1 placeholder in
`wrangler.jsonc` with the real database ID before the first deployment.

## Configuration

- `MOODLE_ORIGIN`: upstream Moodle URL, currently `https://moodle2.vegova.si`
- D1 binding: `DB`
- R2 binding: `UPLOADS`
- Static asset binding: `ASSETS`

The private-files feature remains browser-local in IndexedDB, as in the original app.
