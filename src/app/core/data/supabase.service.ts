import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

const PLACEHOLDER = 'YOUR_SUPABASE_PUBLISHABLE_KEY';

/** Thrown when the app is used without a configured publishable key. */
export class NotConfiguredError extends Error {
  constructor() {
    super('The app is not configured. Add SUPABASE_PUBLISHABLE_KEY to .env and restart.');
  }
}

/**
 * Single owner of the Supabase client. Only the publishable key is ever used here.
 * No localStorage fallback: if configuration is missing, data access is refused.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly configured: boolean;
  private readonly supabase: SupabaseClient | null = null;

  constructor() {
    const key = environment.supabasePublishableKey;
    const url = environment.supabaseUrl;
    this.configured =
      !!key &&
      key !== PLACEHOLDER &&
      !/service_role|sb_secret_/i.test(key) &&
      /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url);

    if (this.configured) {
      this.supabase = createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
    }
  }

  get client(): SupabaseClient {
    if (!this.supabase) throw new NotConfiguredError();
    return this.supabase;
  }
}
