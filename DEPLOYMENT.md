# Putting Floral Haven online

Prices and rules checked 2026-12-29. Nothing in this file has been done yet.

## Two parts

| Part | Folder | What it does |
|---|---|---|
| Website | `aurelia-floral-react/` | The pages visitors see. Plain files. |
| Order server | `backend/` | Products, stock, orders, accounts, admin. Must run all the time and keep files on a disk. |

GitHub Pages can only host the website. The bag needs stock numbers from the order server, so without it nothing can be added.
GitHub also [does not allow Pages to run an online business or shop](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), so `render.yaml` hosts both parts on Render.

## Settings (names only; never write values in this repository)

| Name | Where | Purpose |
|---|---|---|
| `JWT_SECRET` | Order server | Signs logins. Render creates it. |
| `ADMIN_USERNAME` | Order server | Admin login name |
| `ADMIN_PASSWORD_HASH` | Order server | Scrambled admin password. `backend/.env.example` has the command. |
| `CORS_ORIGINS` | Order server | Website address, no path or final slash |
| `VITE_API_URL` | Website build | Order server address. Public, not a secret. |

`NODE_VERSION`, `DATABASE_PATH`, `UPLOADS_DIR`, `BACKUP_DIR`, `TRUST_PROXY` and `SITE_BASE` are already filled in by `render.yaml`.

## First release (owner)

1. Review and merge into `main`. **This also republishes the GitHub Pages site straight away.**
2. Create a Render account, add a card, and connect this GitHub repository.
3. In Render: New > Blueprint. Check the region and the monthly price before applying.
4. Enter the admin settings. The two addresses are not known yet; use the ones Render shows once both services exist, then correct `CORS_ORIGINS` and `VITE_API_URL` and deploy both services again.
5. Run the checks below before telling anyone the address.
6. When the new site works, turn off GitHub Pages so there is only one shop.

To keep the website on GitHub Pages for a demonstration only, set the repository variable `VITE_API_URL` and set `CORS_ORIGINS` to `https://ddenstar.github.io`.

## Checks after every release

- `<order server>/healthz` shows `{"status":"ok"}`.
- Bouquets load, one can be added to the bag, and a test order appears in admin.
- Restart the order server. The test order must still be there.
- First release only: enter a wrong admin password 10 times on one connection until it is blocked, then try from a phone on mobile data. If the phone is blocked too, `TRUST_PROXY` is wrong for the host and all visitors share one limit.
- `/var/data/backups` contains a file for today.

## Undo a release

In Render, open each service, choose the last working deploy and select Rollback. Orders are on the disk and are not rolled back.

## Backups

The order server saves a copy of the database each day in `BACKUP_DIR` and keeps 14. They are on the same disk, so download one regularly to somewhere else. They contain customer details: store them privately and never commit them. Uploaded photos are covered only by Render's [daily disk snapshots, kept 7 days](https://render.com/docs/disks).

To restore: stop the server, move `orders.db` and any `orders.db-journal`, `-wal` or `-shm` file aside, copy the chosen backup to `orders.db`, and start the server.
