// Data-access layer. Components talk to these services only, never to the Supabase client.
// Every write resolves only after the database acknowledges it.
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import type {
  Application,
  ApplicationComment,
  ApplicationHistoryEntry,
  ApplicationInput,
  ApplicationStage,
  ApplicationStatus,
  CommunicationType,
  Job,
  UserProfile,
} from '../models';
import { friendlyError } from './errors';
import {
  CommentRow,
  HistoryRow,
  ApplicationRow,
  JobRow,
  ProfileRow,
  toApplication,
  toApplicationWrite,
  toComment,
  toHistory,
  toJob,
  toProfile,
} from './mappers';
import { SupabaseService } from './supabase.service';

/** Throws a user-friendly error when a Supabase response carries an error. */
function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw new Error(friendlyError(result.error));
  return result.data as T;
}

function requireUserId(auth: AuthService): string {
  const id = auth.userId();
  if (!id) throw new Error('Your session has expired. Please sign in again.');
  return id;
}

export interface ProfileUpdate {
  name: string;
  linkedinUrl: string | null;
  naukriUrl: string | null;
  preferredLocations: string[];
  targetRoles: string[];
  skills: string[];
  experienceYears: number | null;
  expectedSalary: number | null;
  noticePeriod: string | null;
  resumeName: string | null;
}

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly db = inject(SupabaseService);
  private readonly auth = inject(AuthService);

  async getOrCreate(): Promise<UserProfile> {
    const userId = requireUserId(this.auth);
    const existing = unwrap(
      await this.db.client.from('profiles').select('*').eq('id', userId).maybeSingle<ProfileRow>(),
    );
    if (existing) return toProfile(existing);

    // Trigger normally creates this row. Create it if the trigger was missed (e.g. legacy accounts).
    const email = this.auth.user()?.email ?? '';
    const created = unwrap(
      await this.db.client
        .from('profiles')
        .upsert({ id: userId, name: '', email }, { onConflict: 'id' })
        .select('*')
        .single<ProfileRow>(),
    );
    return toProfile(created);
  }

  async update(patch: ProfileUpdate): Promise<UserProfile> {
    const userId = requireUserId(this.auth);
    const row = unwrap(
      await this.db.client
        .from('profiles')
        .update({
          name: patch.name.trim(),
          linkedin_url: patch.linkedinUrl || null,
          naukri_url: patch.naukriUrl || null,
          preferred_locations: patch.preferredLocations,
          target_roles: patch.targetRoles,
          skills: patch.skills,
          experience_years: patch.experienceYears,
          expected_salary: patch.expectedSalary,
          notice_period: patch.noticePeriod || null,
          resume_name: patch.resumeName || null,
        })
        .eq('id', userId)
        .select('*')
        .single<ProfileRow>(),
    );
    return toProfile(row);
  }
}

@Injectable({ providedIn: 'root' })
export class JobService {
  private readonly db = inject(SupabaseService);

  /** Only approved catalogue listings are returned (also enforced by RLS). */
  async listApproved(): Promise<Job[]> {
    const rows = unwrap(
      await this.db.client
        .from('jobs')
        .select('*')
        .eq('is_approved', true)
        .order('posted_at', { ascending: false, nullsFirst: false })
        .returns<JobRow[]>(),
    );
    return rows.map(toJob);
  }
}

@Injectable({ providedIn: 'root' })
export class ApplicationService {
  private readonly db = inject(SupabaseService);
  private readonly auth = inject(AuthService);

  async list(): Promise<Application[]> {
    const rows = unwrap(
      await this.db.client
        .from('applications')
        .select('*')
        .order('updated_at', { ascending: false })
        .returns<ApplicationRow[]>(),
    );
    return rows.map(toApplication);
  }

  /** Creates a tracked application. user_id comes from the session, never from the form. */
  async create(input: ApplicationInput): Promise<Application> {
    const userId = requireUserId(this.auth);
    const payload = toApplicationWrite(input);
    if (input.status !== 'Saved' && !payload.applied_at) payload.applied_at = new Date().toISOString();
    const row = unwrap(
      await this.db.client
        .from('applications')
        .insert({ ...payload, user_id: userId })
        .select('*')
        .single<ApplicationRow>(),
    );
    return toApplication(row);
  }

  async update(id: string, input: ApplicationInput): Promise<Application> {
    const payload = toApplicationWrite(input);
    if (input.status !== 'Saved' && !payload.applied_at) payload.applied_at = new Date().toISOString();
    const row = unwrap(
      await this.db.client.from('applications').update(payload).eq('id', id).select('*').single<ApplicationRow>(),
    );
    return toApplication(row);
  }

  /**
   * Changes status (and optionally stage). Leaving "Saved" stamps applied_at once,
   * so submitted counts stay accurate. The history trigger records the change.
   */
  async setStatus(app: Application, status: ApplicationStatus, stage?: ApplicationStage | null): Promise<Application> {
    const patch: Record<string, unknown> = { status };
    if (status === 'Saved') {
      patch['applied_at'] = null;
      patch['stage'] = null;
    } else {
      patch['applied_at'] = app.appliedAt ?? new Date().toISOString();
      if (stage !== undefined) patch['stage'] = stage;
    }
    const row = unwrap(
      await this.db.client.from('applications').update(patch).eq('id', app.id).select('*').single<ApplicationRow>(),
    );
    return toApplication(row);
  }

  async setStage(app: Application, stage: ApplicationStage | null): Promise<Application> {
    const row = unwrap(
      await this.db.client
        .from('applications')
        .update({ stage })
        .eq('id', app.id)
        .select('*')
        .single<ApplicationRow>(),
    );
    return toApplication(row);
  }

  async delete(id: string): Promise<void> {
    const rows = unwrap(await this.db.client.from('applications').delete().eq('id', id).select('id'));
    if (!rows?.length) throw new Error('That record was not found or you cannot delete it.');
  }

  /** Saves a catalogue job as a "Saved" (not submitted) tracking record. */
  async saveJob(job: Job): Promise<Application> {
    return this.create({
      title: job.title,
      company: job.company,
      location: job.location,
      source: job.source,
      applicationUrl: job.applicationUrl,
      description: job.description,
      status: 'Saved',
      stage: null,
      appliedAt: null,
      recruiterName: null,
      recruiterContact: null,
      interviewAt: null,
      followUpAt: null,
      jobId: job.id,
    });
  }

  /** Removes a saved (unsubmitted) job record. Submitted records are never deleted from here. */
  async unsaveJob(app: Application): Promise<void> {
    if (app.status !== 'Saved') throw new Error('Only saved jobs can be removed from Saved.');
    await this.delete(app.id);
  }

  async history(applicationId: string): Promise<ApplicationHistoryEntry[]> {
    const rows = unwrap(
      await this.db.client
        .from('application_history')
        .select('*')
        .eq('application_id', applicationId)
        .order('created_at', { ascending: true })
        .returns<HistoryRow[]>(),
    );
    return rows.map(toHistory);
  }

  async recentHistory(limit = 15): Promise<ApplicationHistoryEntry[]> {
    const rows = unwrap(
      await this.db.client
        .from('application_history')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)
        .returns<HistoryRow[]>(),
    );
    return rows.map(toHistory);
  }

  async comments(applicationId: string): Promise<ApplicationComment[]> {
    const rows = unwrap(
      await this.db.client
        .from('application_comments')
        .select('*')
        .eq('application_id', applicationId)
        .order('created_at', { ascending: false })
        .returns<CommentRow[]>(),
    );
    return rows.map(toComment);
  }

  async addComment(applicationId: string, body: string, type: CommunicationType): Promise<ApplicationComment> {
    const userId = requireUserId(this.auth);
    const row = unwrap(
      await this.db.client
        .from('application_comments')
        .insert({ user_id: userId, application_id: applicationId, body: body.trim(), communication_type: type })
        .select('*')
        .single<CommentRow>(),
    );
    return toComment(row);
  }

  async updateComment(id: string, body: string, type: CommunicationType): Promise<ApplicationComment> {
    const row = unwrap(
      await this.db.client
        .from('application_comments')
        .update({ body: body.trim(), communication_type: type })
        .eq('id', id)
        .select('*')
        .single<CommentRow>(),
    );
    return toComment(row);
  }

  async deleteComment(id: string): Promise<void> {
    const rows = unwrap(await this.db.client.from('application_comments').delete().eq('id', id).select('id'));
    if (!rows?.length) throw new Error('That comment was not found or you cannot delete it.');
  }
}
