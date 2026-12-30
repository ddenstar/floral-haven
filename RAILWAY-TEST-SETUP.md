# Free test site on Railway: steps for Dennis

Cost: $0. Never add a card. The live GitHub Pages site and `main` do not change.
These steps follow Railway's documentation as of 2026-12-29. They were not tried in a real account, so a button may be named slightly differently.

## Before you start

- **Test data only.** Anyone with the address can open the site. Treat every test order as something you may lose.
- **The code is already public** in the GitHub repository. This branch will be public too. It contains no passwords.
- This branch includes the QA fixes from `fix/qa-bugs` (up to `76e9430`). Later fixes must be added to it, pushed and deployed again.
- Do steps 3 to 6 in this order. The site refuses to start without storage and settings.

## 1. Put the branch on GitHub

Running this yourself is your approval. In PowerShell:

```powershell
cd C:\Users\tcfli\source\repos\floral-haven-practice
git push https://github.com/ddenstar/floral-haven.git team/free-test-hosting:team/free-test-hosting
```

Sign in to GitHub if asked. This adds one branch. Do not merge it: only a change to `main` republishes the live site.

## 2. Create the Railway account

1. Go to [railway.com](https://railway.com) and sign up with the GitHub account that owns `floral-haven`.
2. If GitHub asks which repositories Railway may use, choose **Only select repositories** and pick `floral-haven`.
3. If you are asked for a card or to upgrade to Hobby, stop and close that screen. Neither is needed.

Every new account [starts with a 30-day trial](https://docs.railway.com/pricing/free-trial). See "Around day 30" below.

## 3. Create an empty project with storage

1. **New Project**, then **Empty Project**. Add an **Empty Service** and name it `floral-haven-test`.
2. Right-click the project background, choose to create a **Volume**, and select that service.
3. Set the mount path to exactly `/data`.

Do not add a database. The shop has its own.

## 4. Enter the settings

1. In PowerShell:

   ```powershell
   cd C:\Users\tcfli\source\repos\floral-haven-practice\backend
   git show team/free-test-hosting:backend/make-settings.js | node -
   ```

2. Copy the four lines under "1)" into the service's **Variables** tab, using **RAW Editor**.
3. Save the username and password under "2)" in your password manager. It is a new password made only for this test site.
4. Close that PowerShell window. Do not send the text to anyone, including in Agent Office.

Do not add `PORT` or `TEST_SITE`. The test banner is on unless `TEST_SITE` is set to `0`.

## 5. Connect the code

In the service's **Settings**:

1. **Service Source** > **Connect Repo** > `floral-haven`.
2. Set the branch to `team/free-test-hosting`, **not** `main`.
3. Turn automatic deployments off (**Disable**), so the site changes only when you choose.
4. Set the health check path to `/healthz`.

Press **Deploy** to apply everything. The first build takes a few minutes.

## 6. Get the address

**Settings** > **Networking** > **Public Networking** > **Generate Domain**. Use the free Railway address. Do not buy a domain.

## 7. Check that it works

- [ ] The address ending in `/healthz` shows `{"status":"ok"}`.
- [ ] The home page shows the dark red "Test site. Orders are not real." banner.
- [ ] Add a bouquet to the bag and place an order with made-up details. Do this on a phone too: the checkout should scroll down to Place Order.
- [ ] Open the address ending in `/#admin`, sign in, and find the order.
- [ ] Restart: press Ctrl+K, choose Restart for the deployment, and wait a minute. The order is still in admin.
- [ ] Enter a wrong admin password until it is blocked (10 tries), then sign in correctly from a phone on mobile data. If the phone is blocked too, tell the DevOps agent that `TRUST_PROXY` needs changing.

If all six pass, share the address with the client.

## Around day 30: stay on $0

The trial ends after 30 days or when its one-time $5 is used, and the site stops. Then:

1. Open the **Plans** page and choose **Free**. Do not choose Hobby.
2. Redeploy the service.

Do this promptly. Railway [deletes trial storage 30 days after the trial credit expires](https://docs.railway.com/pricing/free-trial), and its guide does not say whether switching to Free keeps it.

## What could cost money

| Watch for | What to do |
|---|---|
| "Upgrade", "Hobby" ($5/month) or "Pro" | Decline |
| Any request for a card | Decline. With no card, the site stops instead of billing you |
| Buying a domain | Decline. Use the free address |

## Limits of the Free plan

- Sleeps after 5-10 quiet minutes. The next visit is slow and may show an error once; refresh. The trial does not sleep.
- $5 of usage a month. When it runs out, the site stops until the next month and keeps its storage.
- 0.5 GB of storage, 0.5 GB of memory, one project.
- No custom domain and no choice of region.

## If something goes wrong

Open the deployment's logs. The server says in plain words what is missing:

| Message | Fix |
|---|---|
| `No storage is attached` | Step 3 |
| `mounted at ... but orders are saved elsewhere` | Change the mount path to `/data` |
| `JWT_SECRET`, `ADMIN_USERNAME` or `ADMIN_PASSWORD_HASH` | Step 4, then deploy again |

## Undo

- **Go back a version:** open the previous deployment's three-dot menu and choose **Rollback**. Orders stay.
- **Take the site offline:** delete the Railway project. This deletes its test orders.
- **Remove the branch from GitHub:** delete `team/free-test-hosting` on the repository's Branches page. The copy on this computer stays.
