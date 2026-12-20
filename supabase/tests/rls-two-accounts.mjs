// Two-account RLS verification against a Supabase project (staging recommended).
// Uses ONLY the publishable key. Never supply a service_role key here.
//
// Required environment (e.g. in a shell, not committed):
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
//   TEST_EMAIL_A, TEST_PASSWORD_A   (confirmed test account A)
//   TEST_EMAIL_B, TEST_PASSWORD_B   (confirmed test account B)
//
// Creates one temporary application for A, then verifies B cannot read, change, comment on
// or delete it, and that an anonymous visitor sees nothing. Removes its own test data at the end.
// Run: npm run verify:rls
import { createClient } from '@supabase/supabase-js';

const need = (name) => {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}. See the comment at the top of this file.`);
    process.exit(2);
  }
  return v;
};

const url = need('SUPABASE_URL');
const key = need('SUPABASE_PUBLISHABLE_KEY');
if (/service_role|sb_secret_/i.test(key)) {
  console.error('Refusing to run with a privileged key. Use the publishable key.');
  process.exit(2);
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` :: ${detail}` : ''}`);
};

const anon = createClient(url, key, { auth: { persistSession: false } });
const clientA = createClient(url, key, { auth: { persistSession: false } });
const clientB = createClient(url, key, { auth: { persistSession: false } });

const signIn = async (client, email, password) => {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return data.user.id;
};

const idA = await signIn(clientA, need('TEST_EMAIL_A'), need('TEST_PASSWORD_A'));
const idB = await signIn(clientB, need('TEST_EMAIL_B'), need('TEST_PASSWORD_B'));
check('two distinct test accounts', idA !== idB);

// A creates a record
const { data: created, error: createErr } = await clientA
  .from('applications')
  .insert({
    user_id: idA,
    title: 'RLS probe',
    company: 'RLS probe co',
    location: 'Pune',
    source: 'Other',
    status: 'Saved',
    description: 'rls-two-accounts probe, safe to delete',
  })
  .select('id')
  .single();
check('account A can create its own application', !createErr && !!created, createErr?.message);
const appId = created?.id;

try {
  // B cannot read A's record
  const { data: bRead } = await clientB.from('applications').select('id').eq('id', appId);
  check('account B cannot read account A application', (bRead ?? []).length === 0, `rows=${bRead?.length ?? 0}`);

  // B cannot update A's record (0 rows affected, RLS hides it)
  const { data: bUpd } = await clientB.from('applications').update({ title: 'hacked' }).eq('id', appId).select('id');
  check('account B cannot update account A application', (bUpd ?? []).length === 0, `rows=${bUpd?.length ?? 0}`);

  // B cannot delete A's record
  const { data: bDel } = await clientB.from('applications').delete().eq('id', appId).select('id');
  check('account B cannot delete account A application', (bDel ?? []).length === 0, `rows=${bDel?.length ?? 0}`);

  // B cannot insert a record owned by A
  const { error: spoofErr } = await clientB.from('applications').insert({
    user_id: idA,
    title: 'spoof',
    company: 'spoof',
    location: 'Pune',
    source: 'Other',
    status: 'Saved',
  });
  check('account B cannot insert an application owned by account A', !!spoofErr, spoofErr?.message ?? 'no error');

  // B cannot comment on A's application
  const { error: commentErr } = await clientB.from('application_comments').insert({
    user_id: idB,
    application_id: appId,
    body: 'spoof comment',
    communication_type: 'General',
  });
  check('account B cannot comment on account A application', !!commentErr, commentErr?.message ?? 'no error');

  // B cannot read A's history
  const { data: bHist } = await clientB.from('application_history').select('id').eq('application_id', appId);
  check('account B cannot read account A history', (bHist ?? []).length === 0, `rows=${bHist?.length ?? 0}`);

  // B cannot see A's profile
  const { data: bProfile } = await clientB.from('profiles').select('id').eq('id', idA);
  check('account B cannot read account A profile', (bProfile ?? []).length === 0);

  // A can read its own history (created by trigger)
  const { data: aHist } = await clientA.from('application_history').select('event_type').eq('application_id', appId);
  check('account A sees its own history entry created by trigger', (aHist ?? []).some((h) => h.event_type === 'Created'));

  // Anonymous visitor
  const { data: anonApps, error: anonErr } = await anon.from('applications').select('id');
  check('anonymous visitor cannot read applications', !!anonErr || (anonApps ?? []).length === 0, anonErr?.message ?? `rows=${anonApps?.length ?? 0}`);

  const { data: anonJobs, error: anonJobErr } = await anon.from('jobs').select('id');
  check('anonymous visitor cannot read job catalogue', !!anonJobErr || (anonJobs ?? []).length === 0, anonJobErr?.message ?? `rows=${anonJobs?.length ?? 0}`);
} finally {
  // Clean up A's probe record (A owns it, so this is allowed)
  if (appId) {
    const { error } = await clientA.from('applications').delete().eq('id', appId);
    check('cleanup: account A removed its probe record', !error, error?.message);
  }
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
