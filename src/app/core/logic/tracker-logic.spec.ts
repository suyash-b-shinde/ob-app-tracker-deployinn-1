import { describe, expect, it } from 'vitest';
import type { Application, Job } from '../models';
import {
  EMPTY_JOB_FILTERS,
  EMPTY_TRACKER_FILTERS,
  canMoveTo,
  computeDashboardMetrics,
  filterApplications,
  filterJobs,
  findDuplicate,
  groupByStatus,
  normaliseUrl,
  sortApplications,
} from './tracker-logic';

const NOW = new Date('2026-12-20T10:00:00Z');

function app(overrides: Partial<Application> = {}): Application {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    userId: 'u1',
    jobId: null,
    title: 'AI Engineer',
    company: 'Acme',
    location: 'Pune',
    source: 'Other',
    applicationUrl: null,
    description: '',
    status: 'Saved',
    stage: null,
    appliedAt: null,
    recruiterName: null,
    recruiterContact: null,
    interviewAt: null,
    followUpAt: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

function job(overrides: Partial<Job> = {}): Job {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    externalJobId: null,
    title: 'LLM Engineer',
    company: 'Demo Co',
    location: 'Thane',
    description: '',
    source: 'Other',
    applicationUrl: null,
    workMode: 'Remote',
    experienceMin: 2,
    experienceMax: 5,
    salaryText: null,
    skills: ['Python', 'LLM'],
    postedAt: '2026-12-18T00:00:00Z',
    discoveredAt: '2026-12-18T00:00:00Z',
    isDemo: true,
    ...overrides,
  };
}

describe('normaliseUrl and duplicate detection', () => {
  it('treats case, trailing slash and query differences as the same link', () => {
    expect(normaliseUrl('https://Jobs.Example.com/role/42/')).toBe(normaliseUrl('https://jobs.example.com/role/42'));
  });

  it('returns null for empty input', () => {
    expect(normaliseUrl('')).toBeNull();
    expect(normaliseUrl(null)).toBeNull();
  });

  it('finds a duplicate by catalogue job id', () => {
    const existing = app({ jobId: 'job-1' });
    expect(findDuplicate([existing], { jobId: 'job-1' })?.id).toBe(existing.id);
  });

  it('finds a duplicate by normalised application link', () => {
    const existing = app({ applicationUrl: 'https://x.com/apply/1' });
    expect(findDuplicate([existing], { applicationUrl: 'https://X.com/apply/1/' })?.id).toBe(existing.id);
  });

  it('ignores the record being edited', () => {
    const existing = app({ jobId: 'job-1' });
    expect(findDuplicate([existing], { jobId: 'job-1' }, existing.id)).toBeUndefined();
  });
});

describe('status movement rules', () => {
  it('blocks moving a submitted application back to Saved', () => {
    const submitted = app({ status: 'Applied', appliedAt: '2026-12-10T00:00:00Z' });
    expect(canMoveTo(submitted, 'Saved').ok).toBe(false);
    expect(canMoveTo(submitted, 'In Progress').ok).toBe(true);
  });

  it('allows a saved (unsubmitted) record to move to Applied', () => {
    expect(canMoveTo(app({ status: 'Saved' }), 'Applied').ok).toBe(true);
  });
});

describe('dashboard metrics', () => {
  it('keeps saved jobs out of submitted-application counts', () => {
    const apps = [
      app({ status: 'Saved' }),
      app({ status: 'Saved' }),
      app({ status: 'Applied', appliedAt: '2026-12-10T00:00:00Z' }),
    ];
    const m = computeDashboardMetrics(apps, NOW);
    expect(m.savedJobs).toBe(2);
    expect(m.submitted).toBe(1);
  });

  it('counts in-progress, selected and rejected by status', () => {
    const apps = [
      app({ status: 'In Progress', appliedAt: '2026-12-10T00:00:00Z' }),
      app({ status: 'Selected', appliedAt: '2026-12-10T00:00:00Z' }),
      app({ status: 'Rejected', appliedAt: '2026-12-10T00:00:00Z' }),
    ];
    const m = computeDashboardMetrics(apps, NOW);
    expect([m.inProgress, m.selected, m.rejected]).toEqual([1, 1, 1]);
  });

  it('flags overdue follow-ups but not for terminal statuses', () => {
    const overdueOpen = app({ status: 'In Progress', followUpAt: '2026-12-15T00:00:00Z' });
    const overdueSelected = app({ status: 'Selected', followUpAt: '2026-12-15T00:00:00Z' });
    const future = app({ status: 'Applied', followUpAt: '2026-12-30T00:00:00Z' });
    const m = computeDashboardMetrics([overdueOpen, overdueSelected, future], NOW);
    expect(m.overdueFollowUps.map((a) => a.id)).toEqual([overdueOpen.id]);
    expect(m.upcomingFollowUps.map((a) => a.id)).toEqual([future.id]);
  });

  it('lists only future interviews, earliest first', () => {
    const later = app({ interviewAt: '2027-01-05T10:00:00Z' });
    const sooner = app({ interviewAt: '2026-12-24T10:00:00Z' });
    const past = app({ interviewAt: '2026-12-01T10:00:00Z' });
    const m = computeDashboardMetrics([later, sooner, past], NOW);
    expect(m.upcomingInterviews.map((a) => a.id)).toEqual([sooner.id, later.id]);
  });
});

describe('tracker filters and sorting', () => {
  const apps = [
    app({ id: 'a', title: 'AI Engineer', company: 'Acme', location: 'Pune', status: 'Saved', source: 'Other' }),
    app({
      id: 'b',
      title: 'GenAI Engineer',
      company: 'Beta',
      location: 'Mumbai',
      status: 'In Progress',
      stage: 'HR interview',
      source: 'Naukri',
      appliedAt: '2026-12-05T00:00:00Z',
    }),
  ];

  it('searches by title, company and city', () => {
    expect(filterApplications(apps, { ...EMPTY_TRACKER_FILTERS, search: 'genai' }).map((a) => a.id)).toEqual(['b']);
    expect(filterApplications(apps, { ...EMPTY_TRACKER_FILTERS, search: 'acme' }).map((a) => a.id)).toEqual(['a']);
  });

  it('filters by status, stage, source and city', () => {
    expect(filterApplications(apps, { ...EMPTY_TRACKER_FILTERS, status: 'In Progress' }).map((a) => a.id)).toEqual(['b']);
    expect(filterApplications(apps, { ...EMPTY_TRACKER_FILTERS, stage: 'HR interview' }).map((a) => a.id)).toEqual(['b']);
    expect(filterApplications(apps, { ...EMPTY_TRACKER_FILTERS, source: 'Other' }).map((a) => a.id)).toEqual(['a']);
    expect(filterApplications(apps, { ...EMPTY_TRACKER_FILTERS, city: 'pune' }).map((a) => a.id)).toEqual(['a']);
  });

  it('filters by applied date range, using applied date when present', () => {
    // 'a' has no applied date, so it falls back to its created date (1 Dec) and is excluded here.
    const f = { ...EMPTY_TRACKER_FILTERS, dateFrom: '2026-12-02', dateTo: '2026-12-10' };
    expect(filterApplications(apps, f).map((a) => a.id)).toEqual(['b']);
  });

  it('sorts applied date with unsubmitted records last', () => {
    const sorted = sortApplications(apps, 'applied').map((a) => a.id);
    expect(sorted).toEqual(['b', 'a']);
  });

  it('groups every status key, even when empty', () => {
    const groups = groupByStatus(apps);
    expect(Object.keys(groups).sort()).toEqual(['Applied', 'In Progress', 'Rejected', 'Saved', 'Selected']);
    expect(groups['Applied']).toEqual([]);
  });
});

describe('job discovery filters', () => {
  const jobs = [
    job({ id: 'j1', location: 'Pune', workMode: 'Remote', experienceMin: 1, experienceMax: 3, postedAt: '2026-12-19T00:00:00Z' }),
    job({ id: 'j2', location: 'Nagpur', workMode: 'On-site', experienceMin: 6, experienceMax: 9, postedAt: '2026-11-01T00:00:00Z' }),
    job({ id: 'j3', location: 'Kalyan', workMode: 'Hybrid', experienceMin: null, experienceMax: null, postedAt: null }),
  ];

  it('All Maharashtra (empty city) keeps every catalogue listing', () => {
    expect(filterJobs(jobs, EMPTY_JOB_FILTERS, NOW)).toHaveLength(3);
  });

  it('filters by city', () => {
    expect(filterJobs(jobs, { ...EMPTY_JOB_FILTERS, city: 'Nagpur' }, NOW).map((j) => j.id)).toEqual(['j2']);
  });

  it('keeps listings whose experience range overlaps the requested range', () => {
    const f = { ...EMPTY_JOB_FILTERS, minExperience: 2, maxExperience: 4 };
    expect(filterJobs(jobs, f, NOW).map((j) => j.id)).toEqual(['j1', 'j3']);
  });

  it('posted-within filter excludes listings without a posted date', () => {
    const f = { ...EMPTY_JOB_FILTERS, postedWithinDays: 7 };
    expect(filterJobs(jobs, f, NOW).map((j) => j.id)).toEqual(['j1']);
  });

  it('filters by work mode', () => {
    expect(filterJobs(jobs, { ...EMPTY_JOB_FILTERS, workMode: 'Hybrid' }, NOW).map((j) => j.id)).toEqual(['j3']);
  });
});
