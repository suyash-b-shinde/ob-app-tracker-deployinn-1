# OB APP Tracker: Deployinn deployment guide

This guide covers deploying the existing Angular application to Deployinn and connecting it to the
existing Supabase project. It does not create a new database. Supabase stays the only data store.

## 1. What runs where

| Part | Where | Notes |
| --- | --- | --- |
| Angular web app | Deployinn container (nginx) | Built by the `Dockerfile`, served from `dist/` |
| Data, Auth, RLS | Supabase project `zmtaizhzorokgkwerrhs` | Already exists. Migrations are in `supabase/migrations/`. |
| Configuration | Deployinn environment variables | `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. No secrets in files. |

Deployinn treats this project as a **frontend**. It builds the `Dockerfile` and runs the image with nginx:

- **Build stage:** `npm ci` then `npm run build`, producing `dist/index.html` at the root of the output.
- **Serving:** `deployinn-nginx.conf` serves `index.html` for any route that is not a file, so refreshing `/jobs`
  or `/reset-password` works. Missing asset files return 404. Hashed assets are cached for a year. `/healthz` returns `ok`.
- **Runtime config:** `docker/40-runtime-config.sh` runs when the container starts. It reads `SUPABASE_URL` and
  `SUPABASE_PUBLISHABLE_KEY` and injects them into `index.html`. Changing a value needs a redeploy, not a rebuild.
  The script rejects privileged keys and malformed values.

The `server.mjs` Node server is also included for hosts that run Node. It does the same job.

## 3. Before you deploy

1. **Review the migrations** in `supabase/migrations/` and apply them to Supabase if you have not
   already done so. The order is `0001_schema.sql`, `0002_security.sql`, `0003_seed_demo_jobs.sql`.
   Apply them to staging first. The migrations run in Supabase; the Deployinn deploy does not apply them.
2. **Confirm the key type.** Use the **publishable** key. Never use `service_role` or `sb_secret_` keys in
   this app. The server refuses to start with a privileged key.
3. **Install the Deployinn CLI** (needs Node 18 or newer):

   ```bash
   npm install -g deployinn
   deployinn login
   ```

   `npx deployinn login` and `npx deployinn deploy` also work without a global install.

## 4. Deploy

Run these commands from the project folder (the unzipped `ob-app-tracker/`):

```bash
# 1. First deploy. Creates the project and writes .deployinn.json with its id.
deployinn deploy

# 2. Add the Supabase settings. Replace the placeholder with your real publishable key.
deployinn env set <project-name> SUPABASE_URL=https://zmtaizhzorokgkwerrhs.supabase.co
deployinn env set <project-name> SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>

# 3. Redeploy so the running app picks up the variables.
deployinn deploy
```

Use the project name that `deployinn deploy` prints. Alternatively, add the variables in the Deployinn
dashboard. You can also use `deployinn deploy --env SUPABASE_URL=… --env SUPABASE_PUBLISHABLE_KEY=…`,
but the shell history then contains the key, so the `env set` route is safer.

The CLI prints the live address when the deploy finishes.

> **Note.** Deployinn detects this as a frontend and builds the `Dockerfile` in this ZIP. If the dashboard shows a
> different build type, or the nginx welcome page appears, see section 11.

## 5. Environment variables in Deployinn

| Variable | Required | Value | Notes |
| --- | --- | --- | --- |
| `SUPABASE_URL` | Yes | `https://zmtaizhzorokgkwerrhs.supabase.co` | Project URL. Must match `https://<ref>.supabase.co`. |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | The project's publishable key | Public by design. Never use a `service_role` or `sb_secret_` key. |
| `PORT` | Set by platform | Platform value | Do not set manually. |
| `STATIC_DIR` | No | Default `dist/ob-app-tracker/browser` | Only if you move the build output. |

If either Supabase value is missing or invalid, the app loads and shows the "Setup required" page.
It does not fall back to local storage.

## 6. Verify the deployment

Replace `<address>` with the live address from the CLI.

```bash
curl -s https://<address>/healthz                      # expect: ok
curl -s https://<address>/jobs | grep -c __APP_CONFIG__   # expect: 1 (config injected)
```

Then, in a browser:

1. Open `https://<address>/jobs` directly and refresh. You should land on the sign-in page.
2. Open `https://<address>/reset-password`. The page loads, with a notice to use the email link.
3. Sign in with a test account. The dashboard should load your data.
4. Check the DevTools console for errors.

If the sign-in page shows "Setup required", the variables did not reach the container. Check the container logs for the
line "Runtime configuration injected" or the "WARNING" line, then see section 11.

## 7. Connect Supabase to the live address

This step is required. Without it, sign-in redirects and password-reset emails will fail.

In the Supabase dashboard, open **Authentication → URL Configuration**:

- **Site URL:** `https://<address>` (or your custom domain)
- **Redirect URLs:** add `https://<address>/login` and `https://<address>/reset-password`

Keep the local URLs (`http://localhost:4200/...`) if you still develop locally.

If you add a custom domain in Deployinn, repeat this step with the new domain.

## 8. Security checklist

- [ ] Only the publishable key is set in Deployinn. No `service_role`, `sb_secret_`, database password or access token.
- [ ] The migrations were applied to Supabase and the RLS policies are enabled.
- [ ] `verify:rls` was run against staging with two test accounts (`npm run verify:rls`), and it passed.
- [ ] Supabase Auth redirect URLs include the Deployinn address.
- [ ] `.env` was not uploaded. Check the ZIP or the Deployinn file list.
- [ ] Email confirmation settings match what you want for production.

The server adds basic security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`,
`Permissions-Policy`). It does not set a Content-Security-Policy yet. Adding one needs testing against
Supabase and Angular's inline styles first.

## 9. Updating the app

1. Make changes locally. Run `npm test` and `npm run build`.
2. Run `deployinn deploy` from the project folder. `.deployinn.json` tells the CLI which project to update.

Changing only environment variables needs `deployinn deploy` as well, because the app reads them on
startup.

## 10. Local production check

Test the production server on your own machine before deploying:

```bash
npm install
npm run build
SUPABASE_URL=https://zmtaizhzorokgkwerrhs.supabase.co \
SUPABASE_PUBLISHABLE_KEY=<your-publishable-key> \
PORT=8080 npm start
```

Open `http://localhost:8080/jobs` and refresh. You should see the sign-in page.

## 11. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| nginx "Welcome to nginx!" page | Old build layout, or the container has no app files | Use this ZIP (output is at `dist/index.html`), then redeploy with the same name |
| "Setup required" page | Variables not in the container, or not redeployed | `deployinn env set` both variables, then `deployinn deploy`. Check logs for the "WARNING" line. |
| Container exits: "privileged key" | A `service_role` or `sb_secret_` key was used | Replace it with the publishable key |
| Container exits: "SUPABASE_URL must look like" | URL is not `https://<ref>.supabase.co` | Correct the URL |
| Refresh on a deep link gives 404 | Container is not using `deployinn-nginx.conf` | Confirm the Dockerfile is used; redeploy |
| Sign-in fails with a redirect error | Supabase redirect URLs do not include the live address | Complete section 7 |
| Data does not load after sign-in | Migrations not applied, or an RLS error | Check the migrations in Supabase and the browser console |

If the platform ignores the included `Dockerfile`, it builds its own image, which copies `dist/` without the runtime
config script. In that case the app will show the setup page. Ask Deployinn support (hello@deployinn.com) how to run
a custom Dockerfile, or contact them about passing environment variables into the container at start-up.
