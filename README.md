# Floral Haven

Online floral storefront: a React + Vite frontend (`aurelia-floral-react/`) and an Express + SQLite backend (`backend/`).

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for the feature status and the completion checklist.

## Requirements

- **Node.js 22 or newer** for the backend (`better-sqlite3` 13 requires it). Node 24 is recommended.
  The frontend also builds on Node 20, which the GitHub Pages workflow uses.

## Backend

```bash
cd backend
npm ci --ignore-scripts
cp .env.example .env   # then fill in JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD_HASH
npm start              # http://localhost:5000
npm test
```

- `--ignore-scripts` uses the prebuilt SQLite binary that ships with `better-sqlite3`.
  Without it, npm tries to compile from source and fails on machines without `make` and a C++ compiler.
  None of the backend's dependencies need install scripts.
- The server refuses to start, with a clear message, if a required setting is missing or invalid.
  The admin password must be a bcrypt hash; `.env.example` shows how to generate one.
- Optional settings: `PORT` (default 5000), `DATABASE_PATH` (default `backend/orders.db`) and `UPLOADS_DIR` (default `backend/uploads`).
  Relative paths are resolved from the `backend/` folder.
- Tests run against a temporary database and never touch `orders.db`, `uploads/` or `.env`.

## Frontend

```bash
cd aurelia-floral-react
npm ci
npm run dev     # proxies /floral-haven/api and /floral-haven/uploads to localhost:5000
npm run build
```

## Never commit

`.env` files, `*.db` databases and their `-wal`/`-shm` files, backups, `backend/uploads/` and `dist/`.
All of these are listed in `.gitignore`.

## Going online

For the free test site, follow [RAILWAY-TEST-SETUP.md](RAILWAY-TEST-SETUP.md). See [DEPLOYMENT.md](DEPLOYMENT.md) for hosting, settings, release checks and undo steps.
