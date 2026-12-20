# Cloudflare Workers deployment

The Worker is deployed as `moodle` and uses the D1 database `vegova-moodle-wrapper`
and the R2 bucket `vegova-moodle-wrapper-uploads`.

The project now has two runtimes:

- `node server.mjs` remains available for the original local Node.js server.
- `src/index.js` is the Cloudflare Worker implementation used in production.

The Worker keeps the original Moodle proxy behavior, injects the existing files from
`wrapper/`, and stores chat messages, chat attachments and private files on Cloudflare:
messages and file metadata in D1, chat attachments and private files in R2.
The browser no longer stores files in IndexedDB.

## 1. Create Cloudflare resources

Run these commands from the repository root after installing dependencies. Skip any
step that already exists; Wrangler then reports that the resource already exists.

```bash
npm install
npx wrangler login
npx wrangler d1 create vegova-moodle-wrapper
npx wrangler r2 bucket create vegova-moodle-wrapper-uploads
```

The D1 command prints a database ID. Copy that value into `wrangler.jsonc`
as the `database_id` of the `DB` binding. The current project already uses the
database `vegova-moodle-wrapper` and the bucket `vegova-moodle-wrapper-uploads`.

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

The private-files feature now uses the server API `/__vegova/api/files`.
In the Worker, metadata is in the D1 table `files` and file bytes are in R2 under
`files/<id>`. The local Node server stores them in `.wrapper-data/`.
