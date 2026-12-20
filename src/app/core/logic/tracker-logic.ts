// Pure business logic: no Angular, no network. Unit-tested in tracker-logic.spec.ts.
import { APPLICATION_STATUSES, Application, ApplicationStage, ApplicationStatus, Job, JobSource, WorkMode } from '../models';

export const TERMINAL_STATUSES: readonly ApplicationStatus[] = ['Selected', 'Rejected'];

export const MAHARASHTRA_CITIES = [
  'Pune',
  'Mumbai',
  'Navi Mumbai',
  'Thane',
  'Nagpur',
  'Nashik',
  'Kolhapur',
  'Chhatrapati Sambhajinagar',
] as const;

/** Lower-cased host + path, without trailing slash or query, for duplicate detection. */
export function normaliseUrl(url: string | null | undefined): string | null {
  if (!url || !url.trim()) return null;
  try {
    const u = new URL(url.trim());
    return `${u.host}${u.pathname}`.toLowerCase().replace(/\/+$/, '');
  } catch {
    return url.trim().toLowerCase().replace(/\/+$/, '') || null;
  }
}

/** Finds an existing tracked record for the same catalogue job or the same application link. */
export function findDuplicate(
  apps: readonly Application[],
  candidate: { jobId?: string | null; applicationUrl?: string | null },
  ignoreId?: string,
): Application | undefined {
  const url = normaliseUrl(candidate.applicationUrl);
  return apps.find(
    (a) =>
      a.id !== ignoreId &&
      ((!!candidate.jobId && a.jobId === candidate.jobId) || (!!url && normaliseUrl(a.applicationUrl) === url)),
  );
}

/** A "Saved" record is interest only. Submission is confirmed by applied_at being set. */
export function isSubmitted(app: Application): boolean {
  return app.appliedAt !== null;
}

/** Submitted records cannot return to "Saved" without losing their submission date. */
export function canMoveTo(app: Application, target: ApplicationStatus): { ok: boolean; reason?: string } {
  if (target === 'Saved' && isSubmitted(app)) {
    return { ok: false, reason: 'A submitted application cannot go back to Saved. Choose Applied or another status.' };
  }
  return { ok: true };
}

export interface DashboardMetrics {
  savedJobs: number;
  submitted: number;
  inProgress: number;
  selected: number;
  rejected: number;
  upcomingInterviews: Application[];
  overdueFollowUps: Application[];
  upcomingFollowUps: Application[];
}

const timeOf = (iso: string | null): number => (iso ? new Date(iso).getTime() : Number.NaN);

/** Counts and reminders derived from stored records only. Nothing is hard-coded. */
export function computeDashboardMetrics(apps: readonly Application[], now: Date): DashboardMetrics {
  const nowMs = now.getTime();
  const open = apps.filter((a) => !TERMINAL_STATUSES.includes(a.status));

  const upcomingInterviews = apps
    .filter((a) => a.status !== 'Rejected' && timeOf(a.interviewAt) >= nowMs)
    .sort((a, b) => timeOf(a.interviewAt) - timeOf(b.interviewAt));

  const overdueFollowUps = open
    .filter((a) => timeOf(a.followUpAt) < nowMs)
    .sort((a, b) => timeOf(a.followUpAt) - timeOf(b.followUpAt));

  const upcomingFollowUps = open
    .filter((a) => timeOf(a.followUpAt) >= nowMs)
    .sort((a, b) => timeOf(a.followUpAt) - timeOf(b.followUpAt));

  return {
    savedJobs: apps.filter((a) => a.status === 'Saved').length,
    submitted: apps.filter(isSubmitted).length,
    inProgress: apps.filter((a) => a.status === 'In Progress').length,
    selected: apps.filter((a) => a.status === 'Selected').length,
    rejected: apps.filter((a) => a.status === 'Rejected').length,
    upcomingInterviews,
    overdueFollowUps,
    upcomingFollowUps,
  };
}

export interface TrackerFilters {
  search: string;
  company: string;
  city: string;
  source: JobSource | '';
  status: ApplicationStatus | '';
  stage: ApplicationStage | '';
  dateFrom: string; // YYYY-MM-DD, compared against applied date (or created date if not applied)
  dateTo: string;
}

export const EMPTY_TRACKER_FILTERS: TrackerFilters = {
  search: '',
  company: '',
  city: '',
  source: '',
  status: '',
  stage: '',
  dateFrom: '',
  dateTo: '',
};

const includesCI = (haystack: string, needle: string) => haystack.toLowerCase().includes(needle.trim().toLowerCase());

function dayKey(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function filterApplications(apps: readonly Application[], f: TrackerFilters): Application[] {
  return apps.filter((a) => {
    if (f.search && !(includesCI(a.title, f.search) || includesCI(a.company, f.search) || includesCI(a.location, f.search))) {
      return false;
    }
    if (f.company && !includesCI(a.company, f.company)) return false;
    if (f.city && a.location.toLowerCase() !== f.city.toLowerCase()) return false;
    if (f.source && a.source !== f.source) return false;
    if (f.status && a.status !== f.status) return false;
    if (f.stage && a.stage !== f.stage) return false;
    if (f.dateFrom || f.dateTo) {
      const when = a.appliedAt ?? a.createdAt;
      const key = dayKey(when);
      if (f.dateFrom && key < f.dateFrom) return false;
      if (f.dateTo && key > f.dateTo) return false;
    }
    return true;
  });
}

export type SortKey = 'activity' | 'applied' | 'company';

export function sortApplications(apps: readonly Application[], key: SortKey): Application[] {
  const copy = [...apps];
  switch (key) {
    case 'applied':
      return copy.sort((a, b) => {
        const av = timeOf(a.appliedAt);
        const bv = timeOf(b.appliedAt);
        if (Number.isNaN(av) && Number.isNaN(bv)) return timeOf(b.createdAt) - timeOf(a.createdAt);
        if (Number.isNaN(av)) return 1;
        if (Number.isNaN(bv)) return -1;
        return bv - av;
      });
    case 'company':
      return copy.sort((a, b) => a.company.localeCompare(b.company));
    case 'activity':
    default:
      return copy.sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt));
  }
}

export function groupByStatus(apps: readonly Application[]): Record<ApplicationStatus, Application[]> {
  const groups = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, [] as Application[]])) as Record<
    ApplicationStatus,
    Application[]
  >;
  for (const a of apps) groups[a.status].push(a);
  return groups;
}

export interface JobFilters {
  search: string;
  city: string; // '' = All Maharashtra
  minExperience: number | null;
  maxExperience: number | null;
  source: JobSource | '';
  workMode: WorkMode | '';
  postedWithinDays: number; // 0 = any time
}

export const EMPTY_JOB_FILTERS: JobFilters = {
  search: '',
  city: '',
  minExperience: null,
  maxExperience: null,
  source: '',
  workMode: '',
  postedWithinDays: 0,
};

export function filterJobs(jobs: readonly Job[], f: JobFilters, now: Date): Job[] {
  return jobs.filter((j) => {
    // '' means All Maharashtra: the catalogue holds Maharashtra listings only, in any city.
    if (f.city && j.location.toLowerCase() !== f.city.toLowerCase()) return false;
    if (f.search) {
      const hit =
        includesCI(j.title, f.search) ||
        includesCI(j.company, f.search) ||
        j.skills.some((s) => includesCI(s, f.search));
      if (!hit) return false;
    }
    if (f.source && j.source !== f.source) return false;
    if (f.workMode && j.workMode !== f.workMode) return false;
    if (f.minExperience !== null && j.experienceMax !== null && j.experienceMax < f.minExperience) return false;
    if (f.maxExperience !== null && j.experienceMin !== null && j.experienceMin > f.maxExperience) return false;
    if (f.postedWithinDays > 0) {
      if (!j.postedAt) return false;
      const ageDays = (now.getTime() - timeOf(j.postedAt)) / 86_400_000;
      if (ageDays > f.postedWithinDays) return false;
    }
    return true;
  });
}
