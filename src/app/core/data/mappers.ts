// Row types mirror supabase/migrations/0001_schema.sql. Regenerate with
// `supabase gen types typescript --project-id zmtaizhzorokgkwerrhs` once the project is linked.
import type {
  Application,
  ApplicationComment,
  ApplicationHistoryEntry,
  ApplicationInput,
  ApplicationStage,
  ApplicationStatus,
  CommunicationType,
  HistoryEventType,
  Job,
  JobSource,
  UserProfile,
  WorkMode,
} from '../models';

export interface ProfileRow {
  id: string;
  name: string;
  email: string;
  linkedin_url: string | null;
  naukri_url: string | null;
  preferred_locations: string[];
  target_roles: string[];
  skills: string[];
  experience_years: number | null;
  expected_salary: number | null;
  notice_period: string | null;
  resume_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobRow {
  id: string;
  external_job_id: string | null;
  title: string;
  company: string;
  location: string;
  description: string;
  source: JobSource;
  application_url: string | null;
  work_mode: WorkMode;
  experience_min: number | null;
  experience_max: number | null;
  salary_text: string | null;
  skills: string[];
  posted_at: string | null;
  discovered_at: string;
  is_demo: boolean;
}

export interface ApplicationRow {
  id: string;
  user_id: string;
  job_id: string | null;
  title: string;
  company: string;
  location: string;
  source: JobSource;
  application_url: string | null;
  description: string;
  status: ApplicationStatus;
  stage: ApplicationStage | null;
  applied_at: string | null;
  recruiter_name: string | null;
  recruiter_contact: string | null;
  interview_at: string | null;
  follow_up_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommentRow {
  id: string;
  user_id: string;
  application_id: string;
  body: string;
  communication_type: CommunicationType;
  created_at: string;
  updated_at: string;
}

export interface HistoryRow {
  id: string;
  user_id: string;
  application_id: string;
  event_type: HistoryEventType;
  previous_value: string | null;
  new_value: string | null;
  created_at: string;
}

export const toProfile = (r: ProfileRow): UserProfile => ({
  id: r.id,
  name: r.name,
  email: r.email,
  linkedinUrl: r.linkedin_url,
  naukriUrl: r.naukri_url,
  preferredLocations: r.preferred_locations ?? [],
  targetRoles: r.target_roles ?? [],
  skills: r.skills ?? [],
  experienceYears: r.experience_years === null ? null : Number(r.experience_years),
  expectedSalary: r.expected_salary === null ? null : Number(r.expected_salary),
  noticePeriod: r.notice_period,
  resumeName: r.resume_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const toJob = (r: JobRow): Job => ({
  id: r.id,
  externalJobId: r.external_job_id,
  title: r.title,
  company: r.company,
  location: r.location,
  description: r.description,
  source: r.source,
  applicationUrl: r.application_url,
  workMode: r.work_mode,
  experienceMin: r.experience_min,
  experienceMax: r.experience_max,
  salaryText: r.salary_text,
  skills: r.skills ?? [],
  postedAt: r.posted_at,
  discoveredAt: r.discovered_at,
  isDemo: r.is_demo,
});

export const toApplication = (r: ApplicationRow): Application => ({
  id: r.id,
  userId: r.user_id,
  jobId: r.job_id,
  title: r.title,
  company: r.company,
  location: r.location,
  source: r.source,
  applicationUrl: r.application_url,
  description: r.description,
  status: r.status,
  stage: r.stage,
  appliedAt: r.applied_at,
  recruiterName: r.recruiter_name,
  recruiterContact: r.recruiter_contact,
  interviewAt: r.interview_at,
  followUpAt: r.follow_up_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const toComment = (r: CommentRow): ApplicationComment => ({
  id: r.id,
  userId: r.user_id,
  applicationId: r.application_id,
  body: r.body,
  communicationType: r.communication_type,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const toHistory = (r: HistoryRow): ApplicationHistoryEntry => ({
  id: r.id,
  userId: r.user_id,
  applicationId: r.application_id,
  eventType: r.event_type,
  previousValue: r.previous_value,
  newValue: r.new_value,
  createdAt: r.created_at,
});

/** Maps application input to the write payload. user_id is supplied by the service, never the form. */
export const toApplicationWrite = (input: ApplicationInput) => ({
  title: input.title.trim(),
  company: input.company.trim(),
  location: input.location.trim(),
  source: input.source,
  application_url: input.applicationUrl || null,
  description: input.description.trim(),
  status: input.status,
  stage: input.status === 'Saved' ? null : input.stage,
  applied_at: input.status === 'Saved' ? null : input.appliedAt,
  recruiter_name: input.recruiterName || null,
  recruiter_contact: input.recruiterContact || null,
  interview_at: input.interviewAt || null,
  follow_up_at: input.followUpAt || null,
  ...(input.jobId !== undefined ? { job_id: input.jobId } : {}),
});
