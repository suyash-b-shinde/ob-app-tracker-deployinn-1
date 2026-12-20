# OB APP Tracker

An AI-engineer job discovery and application tracker for candidates in Maharashtra. Track applications through five statuses, record recruiter notes and interview dates, and see dashboard figures calculated from your own records.

- **Frontend:** Angular 22, TypeScript, signals, no UI framework.
- **Backend:** Supabase (PostgreSQL, Auth, Data API) via `@supabase/supabase-js`. No custom server.
- **Data:** stored in your Supabase project only. Nothing is written to localStorage.

> **Demo data.** Job listings in V1 are sample records labelled "Demo". They are not verified or currently open vacancies, and they have no application links. Live LinkedIn or Naukri aggregation is out of scope.

---

> **Deploying to Deployinn?** See [DEPLOYMENT_README.md](DEPLOYMENT_README.md).

## 1. Prerequisites

- Node.js 22 or later, npm 10 or later
- A Supabase project (the existing `OB APP Tracker` project, project reference `zmtaizhzorokgkwerrhs`)
- The project's **publishable** key (Supabase dashboard → Connect, or Settings → API Keys)

## 2. Configure the publishable key

```bash
cp .env.example .env
```

Edit `.env` and set:

```dotenv
SUPABASE_URL=https://zmtaizhzorokgkwerrhs.supabase.co
SUPABASE_PUBLISHABLE_KEY=<your publishable key>
```

Rules that keep the app safe:

- Only the **publishable** key belongs here. Never add a `service_role` key, `sb_secret_` key, database password or access token. The build refuses privileged keys.
- `.env` and the generated `src/environments/environment.ts` are git-ignored.
- Without a key the app shows a "Setup required" screen. It does **not** fall back to local storage.

## 3. Install and run

```bash
npm install
npm start          # http://localhost:4200
```

`npm start`, `npm run build` and `npm test` each regenerate `src/environments/environment.ts` from `.env` first.

## 4. Database setup (apply on staging first)

The migrations are in `supabase/migrations/` and must run in order:

| File | Purpose |
| --- | --- |
| `0001_schema.sql` | Tables, check constraints, unique indexes, timestamps, least-privilege grants |
| `0002_security.sql` | Row Level Security policies, status/stage history trigger, profile bootstrap trigger |
| `0003_seed_demo_jobs.sql` | Twelve clearly labelled demo listings. Idempotent. |

Apply them through the Supabase SQL editor or the CLI (`supabase db push` after `supabase link`). The migrations create objects only. They do not drop or overwrite existing tables. **Review the SQL and apply to a staging or local project before the live project.** The live project has not been changed by this build.

After the migrations, regenerate database types when the project is linked:

```bash
npx supabase gen types typescript --project-id zmtaizhzorokgkwerrhs > src/app/core/data/database.types.ts
```

The row mappers in `src/app/core/data/mappers.ts` are currently written by hand from the schema. Switching to the generated types is a follow-up.

## 5. Auth configuration (Supabase dashboard → Authentication)

- **URL configuration.** Set the Site URL to your app origin (for example `http://localhost:4200` in development). Add these redirect URLs: `http://localhost:4200/login` and `http://localhost:4200/reset-password`, plus your production equivalents.
- **Email confirmation.** The app supports it. When confirmation is on, sign-up shows "check your email". When it is off, sign-up signs the user in directly. Either setting works.
- **Password reset.** Uses Supabase's built-in reset email. The reset page works only from the link in that email.

## 6. Verification

| Check | Command | What it proves |
| --- | --- | --- |
| Unit tests | `npm test` | Dashboard metrics, filters, duplicate detection, move rules, job filters |
| Migrations and RLS (local Postgres) | `npm i -D @electric-sql/pglite` then `node supabase/tests/migrations-check.mjs` | The migrations apply, the history trigger works, and two accounts and an anonymous visitor are isolated. Uses a stub `auth` schema. |
| RLS on a real project | `SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… TEST_EMAIL_A=… TEST_PASSWORD_A=… TEST_EMAIL_B=… TEST_PASSWORD_B=… npm run verify:rls` | Account B cannot read, change, delete or comment on account A's data, through the real Data API. Use two **test accounts on staging**. The script creates and removes one probe record. |

Run `verify:rls` against staging before you use real data. Its checks cover the same rules as the local check, but against the real Auth service.

## 7. Using the app

1. **Register or sign in.** Complete your profile under **Profile** (cities, target titles, skills, experience, salary, notice period).
2. **Jobs.** Filter by city (blank = All Maharashtra), experience, source, work mode or posting date. Save a job. Use **Open original** when a link exists. After you apply on the external site, press **I applied** and confirm.
3. **Application Tracker.** Use Kanban (drag a card between columns, or use the status menu on each card) or Table. Add applications manually with **Add application**. Open a card to add interview and follow-up dates, recruiter details, timestamped notes and read the status history.
4. **Dashboard.** Figures come from your records. Clicking a figure opens the tracker filtered to it. Reminders list overdue and upcoming follow-ups and interviews.

### Status rules

| Status | Meaning | Counted as submitted? |
| --- | --- | --- |
| Saved | Interested, not yet applied | No (`applied_at` stays empty) |
| Applied | Submitted, awaiting response | Yes |
| In Progress | Screening, assessment, interviews | Yes |
| Selected | Offer or selection confirmed | Yes |
| Rejected | Not selected | Yes |

Moving out of Saved stamps the applied date once. A submitted application cannot be moved back to Saved.

## 8. Security model

- **Row Level Security** is enabled on every exposed table. Users read and write only their own applications, comments and history. Profiles are readable and writable only by their owner.
- **Ownership is enforced in the database.** `user_id` comes from the signed-in session, never from a form. Composite foreign keys make comments and history belong to the same user as their application.
- **History is read-only to clients.** Status and stage changes are recorded by a trigger that runs with a fixed `search_path`. Clients have no insert, update or delete rights on history.
- **Catalogue jobs are write-protected.** Ordinary users can read approved listings only. Writes need an administrative or server process.
- **Least privilege.** Supabase's default broad grants are revoked, then re-granted per table.
- **No secrets in the browser.** Only the publishable key is shipped.
- **Errors never claim success.** A save shows success only after the database acknowledges it. RLS denials, expired sessions and network failures produce clear messages.

## 9. Project layout

```
src/app/
  core/
    auth/        AuthService, route guards
    data/        Supabase client, row mappers, services, error mapping
    logic/       Pure business rules and their unit tests
    models.ts    Typed domain models
  layout/        Signed-in shell and navigation
  features/      setup, auth, dashboard, jobs, tracker, profile
  shared/        Badges, modal, confirm dialog, notifications
supabase/
  migrations/    0001 schema, 0002 security, 0003 demo seed
  tests/         Migration check (PGlite), two-account RLS check
scripts/gen-env.mjs   Writes environment.ts from .env
```

## 10. Limitations of V1

- Job listings are demo data. There is no live aggregation of LinkedIn or Naukri, and no automated submissions. Official APIs or licensed feeds would be needed for live listings.
- Resume files are not uploaded. The profile stores a resume name only. The `resume_path` column is reserved for a future private Storage bucket.
- There are no email or push reminders. Reminders appear on the dashboard only.
- No recruiter email reading or AI matching.
- Drag and drop uses the browser's native HTML5 drag events. Touch devices should use the status menu on each card.
- The salary field is a plain number, read as annual INR. The app does not convert or validate currency.
- Manual applications are duplicate-checked by application link only. Two manual entries with the same title and company are allowed.
- Realtime updates are not used. Refresh the page to see changes made on another device.
- The production bundle budget was raised to 600 kB warning / 750 kB error because the Supabase client is loaded at startup.
- Migrations and RLS were verified against PGlite with a stub `auth` schema, and the UI was smoke-tested with mocked API responses. Neither has run against your live Supabase project yet. Run `verify:rls` on staging before real data is used.
