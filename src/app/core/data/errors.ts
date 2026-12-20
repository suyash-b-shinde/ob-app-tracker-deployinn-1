import { NotConfiguredError } from './supabase.service';

/**
 * Converts Supabase, Postgres and network errors into messages a user can act on.
 * Never reports a save as successful when the database did not acknowledge it.
 */
export function friendlyError(error: unknown): string {
  if (error instanceof NotConfiguredError) return error.message;

  const e = error as { message?: string; code?: string; status?: number } | null;
  const message = (e?.message ?? '').toLowerCase();
  const code = e?.code ?? '';

  if (code === '23505') return 'This already exists in your tracker (duplicate entry).';
  if (code === '23514' || code === '23502') return 'Some values are invalid. Please check the form and try again.';
  if (code === '23503') return 'The linked record no longer exists. Refresh and try again.';
  if (code === '42501' || message.includes('row-level security') || message.includes('permission denied')) {
    return 'You do not have permission to do that. Try signing in again.';
  }
  if (message.includes('jwt expired') || message.includes('not authenticated') || e?.status === 401) {
    return 'Your session has expired. Please sign in again.';
  }
  if (message.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (message.includes('email not confirmed')) return 'Please confirm your email address first. Check your inbox.';
  if (message.includes('user already registered')) return 'An account with this email already exists. Try signing in.';
  if (message.includes('password should be at least')) return 'Password is too short. Use at least 6 characters.';
  if (message.includes('rate limit') || e?.status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (message.includes('failed to fetch') || message.includes('network')) {
    return 'Network problem. Check your connection; nothing was saved.';
  }
  return 'Something went wrong. Nothing was saved. Please try again.';
}
