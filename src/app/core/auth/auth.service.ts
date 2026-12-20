import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../data/supabase.service';
import { friendlyError } from '../data/errors';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly db = inject(SupabaseService);

  private readonly sessionSignal = signal<Session | null>(null);
  private readonly initialisedSignal = signal(false);

  readonly session = this.sessionSignal.asReadonly();
  readonly user = computed<User | null>(() => this.sessionSignal()?.user ?? null);
  readonly userId = computed<string | null>(() => this.user()?.id ?? null);
  readonly initialised = this.initialisedSignal.asReadonly();
  readonly configured = this.db.configured;

  private initPromise: Promise<void> | null = null;

  /** Restores any existing session and keeps state in sync with Supabase Auth. */
  init(): Promise<void> {
    if (!this.configured) {
      this.initialisedSignal.set(true);
      return Promise.resolve();
    }
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const { data } = await this.db.client.auth.getSession();
        this.sessionSignal.set(data.session);
        this.db.client.auth.onAuthStateChange((_event, session) => this.sessionSignal.set(session));
        this.initialisedSignal.set(true);
      })();
    }
    return this.initPromise;
  }

  /** Returns true when Supabase needs the user to confirm their email before a session exists. */
  async signUp(name: string, email: string, password: string): Promise<{ needsConfirmation: boolean }> {
    const { data, error } = await this.db.client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { name: name.trim() },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    if (error) throw new Error(friendlyError(error));
    return { needsConfirmation: !data.session };
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.db.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(friendlyError(error));
  }

  async signOut(): Promise<void> {
    const { error } = await this.db.client.auth.signOut();
    if (error) throw new Error(friendlyError(error));
  }

  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await this.db.client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    // Respond the same way whether or not the account exists, to avoid account enumeration.
    if (error && !/rate limit|too many/i.test(error.message)) return;
    if (error) throw new Error(friendlyError(error));
  }

  async setNewPassword(password: string): Promise<void> {
    const { error } = await this.db.client.auth.updateUser({ password });
    if (error) throw new Error(friendlyError(error));
  }
}
