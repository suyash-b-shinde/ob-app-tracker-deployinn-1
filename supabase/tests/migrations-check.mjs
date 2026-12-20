// OB APP Tracker: migration and RLS check using Postgres (PGlite) with a stub Supabase auth schema.
// Setup once:  npm i -D @electric-sql/pglite   (run from the project root)
// Run:         node supabase/tests/migrations-check.mjs
// Checks: migrations apply, RLS isolation between two accounts and anonymous access,
// history trigger, constraints, duplicate prevention, cascade rules and seed idempotency.
// Note: auth is a stub. Run supabase/tests/rls-two-accounts.mjs against a real project as well.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const MIG = resolve(here, '../migrations');
const db = new PGlite();
let passed = 0;
let failed = 0;
const results = [];

function check(name, ok, detail = '') {
  if (ok) passed++; else failed++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
}

async function expectError(name, fn, codeLike) {
  try {
    await fn();
    check(name, false, 'expected an error, got none');
  } catch (e) {
    const msg = String(e.message ?? e);
    const ok = codeLike ? msg.includes(codeLike) || String(e.code ?? '') === codeLike : true;
    check(name, ok, msg.slice(0, 140));
  }
}

async function asUser(uid) {
  await db.exec('reset role');
  if (uid) {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
    await db.exec('set role authenticated');
  } else {
    await db.exec('set role anon');
  }
}

async function asAdmin() {
  await db.exec('reset role');
}

const scalar = async (sql, params = []) => (await db.query(sql, params)).rows[0];

await db.exec(readFileSync(resolve(here, 'stub-auth.sql'), 'utf8'));
await db.exec(readFileSync(`${MIG}/0001_schema.sql`, 'utf8'));
await db.exec(readFileSync(`${MIG}/0002_security.sql`, 'utf8'));
await db.exec(readFileSync(`${MIG}/0003_seed_demo_jobs.sql`, 'utf8'));
check('migrations 0001-0003 apply cleanly on empty schema', true);

// Two accounts. Creating an auth user should create a profile via trigger.
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.com', '{"name":"Asha"}'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.com', '{"name":"Bala"}')`);
const profA = await scalar(`select name, email from public.profiles where id='11111111-1111-1111-1111-111111111111'`);
check('profile auto-created on signup with name/email', profA?.name === 'Asha' && profA?.email === 'a@example.com', JSON.stringify(profA));

const jobCount = await scalar(`select count(*)::int as n from public.jobs where is_demo and is_approved`);
check('seed inserted 12 approved demo jobs', jobCount.n === 12, `got ${jobCount.n}`);

// Idempotency: rerun the seed
await db.exec(readFileSync(`${MIG}/0003_seed_demo_jobs.sql`, 'utf8'));
const jobCount2 = await scalar(`select count(*)::int as n from public.jobs`);
check('seed is idempotent on rerun', jobCount2.n === 12, `got ${jobCount2.n}`);

const demoJobId = (await scalar(`select id from public.jobs where external_job_id='demo-001'`)).id;
const unapprovedId = (await scalar(`insert into public.jobs (external_job_id,title,company,location,source,is_approved)
  values ('internal-x','Hidden role','Co','Pune','Other',false) returning id`)).id;

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
let appA;

// --- User A creates own data
await asUser(A);
appA = await scalar(`insert into public.applications (user_id, job_id, title, company, location, source, status, description)
  values ($1, $2, 'AI/ML Engineer', 'Demo Analytics Co.', 'Pune', 'Other', 'Saved', '') returning id`, [A, demoJobId]);
appA = appA.id;
check('user A can insert own application linked to approved job', !!appA);

await asUser(A);
const aSees = await scalar(`select count(*)::int as n from public.applications`);
check('user A sees own application', aSees.n === 1, `got ${aSees.n}`);
const aJobs = await scalar(`select count(*)::int as n from public.jobs`);
check('user A can read approved catalogue (12) but not unapproved job', aJobs.n === 12, `got ${aJobs.n}`);

await expectError('user A cannot link application to unapproved job',
  () => db.query(`insert into public.applications (user_id, job_id, title, company, location, source, status)
    values ($1, $2, 'x', 'y', 'Pune', 'Other', 'Saved')`, [A, unapprovedId]), '42501');

await expectError('user A cannot insert a catalogue job',
  () => db.query(`insert into public.jobs (title,company,location,source) values ('x','y','Pune','Other')`), '42501');

// Duplicate prevention
await expectError('duplicate tracking of same catalogue job is rejected',
  () => db.query(`insert into public.applications (user_id, job_id, title, company, location, source, status)
    values ($1, $2, 'dup', 'dup', 'Pune', 'Other', 'Saved')`, [A, demoJobId]), '23505');

// Check constraint: Saved must not carry applied_at
await expectError('Saved application cannot have applied_at set',
  () => db.query(`insert into public.applications (user_id, title, company, location, source, status, applied_at)
    values ($1, 't', 'c', 'Pune', 'Other', 'Saved', now())`, [A]), '23514');

// Status change creates history via trigger
await asUser(A);
await db.query(`update public.applications set status='Applied', applied_at=now() where id=$1`, [appA]);
await db.query(`update public.applications set status='In Progress', stage='Technical interview' where id=$1`, [appA]);
const hist = (await db.query(`select event_type, previous_value, new_value from public.application_history
  where application_id=$1 order by created_at, id`, [appA])).rows;
const kinds = hist.map((h) => h.event_type).join(',');
check('history records Created, StatusChanged, StageChanged',
  kinds.includes('Created') && kinds.includes('StatusChanged') && kinds.includes('StageChanged'), kinds);
check('history previous/new values are correct for status change',
  hist.some((h) => h.event_type === 'StatusChanged' && h.previous_value === 'Saved' && h.new_value === 'Applied'));

await expectError('client cannot forge a history row',
  () => db.query(`insert into public.application_history (user_id, application_id, event_type, new_value)
    values ($1, $2, 'StatusChanged', 'Selected')`, [A, appA]), '42501');
await expectError('client cannot edit history',
  () => db.query(`update public.application_history set new_value='Selected' where application_id=$1`, [appA]), '42501');

await expectError('client cannot delete its profile row',
  () => db.query(`delete from public.profiles where id=$1`, [A]), '42501');
await expectError('client cannot insert into jobs even via grant path',
  () => db.query(`insert into public.jobs (title,company,location,source) values ('x','y','Pune','Other')`), '42501');

// Comments on own application
await asUser(A);
const cA = await scalar(`insert into public.application_comments (user_id, application_id, body, communication_type)
  values ($1, $2, 'HR shortlisted me', 'Email') returning id`, [A, appA]);
check('user A can add comment to own application', !!cA.id);

// --- User B tries to access A's data
await asUser(B);
const bApps = await scalar(`select count(*)::int as n from public.applications`);
check('user B cannot see user A applications', bApps.n === 0, `got ${bApps.n}`);
const bHist = await scalar(`select count(*)::int as n from public.application_history`);
check('user B cannot read user A history', bHist.n === 0, `got ${bHist.n}`);
const bComments = await scalar(`select count(*)::int as n from public.application_comments`);
check('user B cannot read user A comments', bComments.n === 0, `got ${bComments.n}`);
const bProfiles = await scalar(`select count(*)::int as n from public.profiles`);
check('user B sees only own profile', bProfiles.n === 1, `got ${bProfiles.n}`);

const upd = await db.query(`update public.applications set status='Rejected' where id=$1 returning id`, [appA]);
check('user B cannot update user A application', upd.rows.length === 0, `rows=${upd.rows.length}`);
const del = await db.query(`delete from public.applications where id=$1 returning id`, [appA]);
check('user B cannot delete user A application', del.rows.length === 0, `rows=${del.rows.length}`);

await expectError('user B cannot insert an application owned by user A',
  () => db.query(`insert into public.applications (user_id, title, company, location, source, status)
    values ($1, 'x', 'y', 'Pune', 'Other', 'Saved')`, [A]), '42501');
await expectError('user B cannot comment on user A application (forged user_id)',
  () => db.query(`insert into public.application_comments (user_id, application_id, body)
    values ($1, $2, 'spoof')`, [B, appA]), '23503');
await expectError('user B cannot write profile row for user A',
  () => db.query(`update public.profiles set name='hacked' where id=$1`, [A]).then((r) => {
    if (r.affectedRows === 0 && r.rows.length === 0) throw new Error('no rows (42501 equivalent)');
  }), '42501');

const aProfileAfter = await (async () => { await asAdmin(); return scalar(`select name from public.profiles where id=$1`, [A]); })();
check('user A profile unchanged after attack', aProfileAfter.name === 'Asha');

// --- Anonymous visitor
await asUser(null);
const anonApps = await db.query(`select id from public.applications`).catch((e) => ({ err: e.message }));
check('anonymous visitor cannot read applications', !!anonApps.err && anonApps.err.includes('permission denied'), anonApps.err ?? `rows=${anonApps.rows?.length}`);
const anonJobs = await db.query(`select id from public.jobs`).catch((e) => ({ err: e.message }));
check('anonymous visitor cannot read job catalogue', !!anonJobs.err, anonJobs.err ?? `rows=${anonJobs.rows?.length}`);
const anonProfiles = await db.query(`select id from public.profiles`).catch((e) => ({ err: e.message }));
check('anonymous visitor cannot read profiles', !!anonProfiles.err, anonProfiles.err ?? `rows=${anonProfiles.rows?.length}`);

// Owner can still delete own application; cascade removes comments and history
await asUser(A);
const delA = await db.query(`delete from public.applications where id=$1 returning id`, [appA]);
check('owner can delete own application', delA.rows.length === 1);
await asAdmin();
const orphans = await scalar(`select (select count(*) from public.application_comments where application_id=$1)::int as c,
  (select count(*) from public.application_history where application_id=$1)::int as h`, [appA]);
check('deleting application cascades to comments and history', orphans.c === 0 && orphans.h === 0, JSON.stringify(orphans));

// Application snapshot survives catalogue removal (SET NULL)
await asAdmin();
const appB = await scalar(`insert into public.applications (user_id, job_id, title, company, location, source, status)
  values ($1, $2, 't', 'c', 'Pune', 'Other', 'Saved') returning id`, [A, demoJobId]);
await db.query(`delete from public.jobs where id=$1`, [demoJobId]);
const snap = await scalar(`select job_id, title from public.applications where id=$1`, [appB.id]);
check('removing a catalogue job keeps user snapshot (job_id set null)', snap.job_id === null && snap.title === 't');

await asAdmin();
console.log(results.join('\n'));
console.log(`\n${passed} passed, ${failed} failed`);
await db.close();
process.exit(failed ? 1 : 0);
