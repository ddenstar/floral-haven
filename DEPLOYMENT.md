# Putting Floral Haven online

Floral Haven is a client's website. **Testing must cost nothing. The client pays for hosting if they want real orders.**
Prices and limits checked 2026-12-29. Nothing in this file has been done yet.

`Dockerfile` packs the website and the order server into one program on one address. Every option below uses the same package, so moving host later needs no rewrite.

## 1. Free, for testing

### A. Railway Free (recommended)

[Plan details](https://docs.railway.com/pricing/free-plan): $0, no card, $5 of usage included each month, one 0.5 GB volume. With no card on file it stops when the allowance is used, and the data is kept.

Limits: sleeps after 5-10 quiet minutes, so the first visit is slow and [may show an error once](https://docs.railway.com/reference/app-sleeping); no custom domain; no choice of region; one project.

1. Create a Railway account without a card and connect the GitHub repository.
2. New project > this repository. Pick the branch to test. `main` does not need to change.
3. Add a volume to the service with mount path `/data`. **Without it every order is lost on restart.**
4. Add the variables `JWT_SECRET`, `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH`. `backend/.env.example` has the commands. Use a password made only for testing.
5. Set the health check path to `/healthz` and generate a public address.
6. Run the checks below.

### B. Cloudflare quick tunnel, from your own computer

[No account or card](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/). Good for showing the shop during a call. It works only while the computer and both windows are on, and the address changes every time.

Install `cloudflared`, fill in `backend/.env` (see `README.md`), then in PowerShell from the project folder:

```powershell
cd aurelia-floral-react; npm ci
$env:SITE_BASE='/'; $env:TEST_SITE='1'; npm run build
cd ../backend; npm ci --ignore-scripts
$env:SITE_DIR='../aurelia-floral-react/dist'; $env:TRUST_PROXY='1'; npm start
```

In a second window: `cloudflared tunnel --url http://localhost:5000`. It prints the address to share. Ctrl+C in both windows takes it offline.

### Not suitable

- Render Free: [deletes files whenever it sleeps or restarts](https://render.com/docs/free), so test orders vanish after 15 quiet minutes.
- Cloudflare Workers Free: cannot run this server as written. The database and upload code would need rewriting, and one password check uses about 200 ms of processor time against a [10 ms limit](https://developers.cloudflare.com/workers/platform/limits/).
- GitHub Pages: cannot run the order server and [does not allow online shops](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

## 2. Real orders, paid by the client

The client opens the hosting account in their own name with their own card, and invites the developer. Start fresh there rather than transferring the test project: [Railway transfers need a paid plan on both sides](https://docs.railway.com/projects), and test orders should not come along.

- Railway Hobby: [from $5/month](https://railway.com/pricing), which includes $5 of usage. Same steps as above.
- Render: about $7.25/month. Use `render.client-paid.yaml` as the Blueprint Path.

Set `TEST_SITE=0` and deploy again to remove the test banner. Before launch the shop also needs payment, new-order alerts, delivery and tax rules, and real products.

## Checks after every release

- `/healthz` shows `{"status":"ok"}`.
- The test banner shows on a test site, and does not show on the real one.
- A bouquet can be added to the bag, and a test order appears in admin (`#admin`).
- Restart the service. The test order must still be there. If not, the volume is missing.
- First release on a host: enter a wrong admin password 10 times until blocked, then try from a phone on mobile data. If the phone is blocked too, `TRUST_PROXY` is wrong for that host.

## Undo a release

Redeploy the last working deployment from the host's dashboard. Orders are on the volume and are not rolled back. To take a test site offline, delete its project; that also deletes its test orders.

## Settings (names only; never write values in this repository)

`JWT_SECRET`, `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` are required. `TEST_SITE` is optional: `1` (the default) shows the test banner, `0` removes it. The `Dockerfile` fills in the rest.

If the website and server are ever hosted separately, the website build also needs `VITE_API_URL` and the server needs `CORS_ORIGINS`.

## Backups

The server saves a daily copy in `/data/backups` and keeps 14. They are on the same disk, so a real shop must also download one regularly. They contain customer details: store them privately and never commit them.

To restore: stop the server, move `orders.db` and any `orders.db-journal`, `-wal` or `-shm` file aside, copy the chosen backup to `orders.db`, and start the server.
