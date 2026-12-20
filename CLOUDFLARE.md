# Cloudflare Workers deployment

The wrapper serves two sites from one address:

- Moodle at `/`
- EKM at `/ekm/`

Both sites keep their own UI. The wrapper only adds its menu items (private files,
shared chat, a link to the other site) and injects `wrapper/client.js` and
`wrapper/client.css`. Private files are shared between the two sites for the same
browser session: when a Moodle user is signed in, the same owner
(`moodle-user:<id>`) is stored in `localStorage` and used on both sites.

The current combined version uses the Worker name `vegova-wrapper` and the D1
database `vegova-moodle-wrapper` and the R2 bucket `vegova-moodle-wrapper-uploads`.
The earlier Moodle-only version is kept as the `moodle` Worker and as the git tag
`moodle-only-backup`.

The project has two runtimes:

- `node server.mjs` is the local Node.js server (`npm run dev`).
- `src/index.js` is the Cloudflare Worker implementation.

The wrapper keeps the original Moodle and EKM proxy behavior, injects the existing
files from `wrapper/`, and stores chat messages, chat attachments and private files
on the server: messages and file metadata in D1, chat attachments and private files
in R2 for the Worker, or in `.wrapper-data/` for the Node server.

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
- `EKM_ORIGIN`: upstream EKM URL, currently `https://ekm.vegova.si`
- EKM path prefix: `/ekm` (set in `server.mjs` and `src/index.js`)
- D1 binding: `DB`
- R2 binding: `UPLOADS`
- Static asset binding: `ASSETS`

The private-files feature now uses the server API `/__vegova/api/files`.
In the Worker, metadata is in the D1 table `files` and file bytes are in R2 under
`files/<id>`. The local Node server stores them in `.wrapper-data/`.
