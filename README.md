# Vegova Moodle wrapper

This project is a small web proxy for two school sites:

- Moodle at `/`
- EKM (Chamilo) at `/ekm/`

The wrapper keeps the original sites and adds a few features:

- A shared chat for all users, with file attachments.
- Private files for each user. The files are shared between Moodle and EKM in
  the same browser.
- Menu items to switch between Moodle and EKM.

The wrapper injects `wrapper/client.js` and `wrapper/client.css` into the pages
of both sites.

## Two runtimes

The same behavior exists in two places:

- `server.mjs` is a local Node.js server. It stores data in `.wrapper-data/`.
- `src/index.js` is a Cloudflare Worker. It stores messages and file metadata
  in D1 and file bytes in R2.

## Install

```bash
npm install
```

## Run locally (Node.js server)

```bash
npm run dev
```

Then open <http://127.0.0.1:5173/>.

You can change the port with the `PORT` variable. You can change the upstream
sites with `MOODLE_ORIGIN` and `EKM_ORIGIN`.

## Run locally (Cloudflare Worker)

First apply the database migrations to the local D1 database:

```bash
npm run db:local
```

Then start the Worker:

```bash
npm run dev:worker
```

## Checks and build

```bash
npm run check
npm run build
```

Both commands run the same syntax check on `server.mjs`, `src/index.js` and
`wrapper/client.js`.

## Deploy

```bash
npm run deploy
```

Read [CLOUDFLARE.md](CLOUDFLARE.md) for Cloudflare setup: D1 database, R2
bucket, migrations and Git integration.

## Project layout

- `server.mjs` - local Node.js server and proxy.
- `src/index.js` - Cloudflare Worker and proxy.
- `wrapper/client.js` - browser script for the chat and private-files panels.
- `wrapper/client.css` - styles for the injected panels.
- `migrations/` - D1 SQL migrations for the Worker.
- `wrangler.jsonc` - Cloudflare Worker configuration.
- `CLOUDFLARE.md` - Cloudflare deployment guide.
