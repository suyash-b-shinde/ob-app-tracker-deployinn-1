// Typed domain models. Mirror the snake_case SQL schema in supabase/migrations via data/mappers.ts.

export const APPLICATION_STATUSES = ['Saved', 'Applied', 'In Progress', 'Selected', 'Rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STAGES = [
  'Awaiting response',
  'Shortlisted',
  'Assessment',
  'Technical interview',
  'HR interview',
  'Offer received',
] as const;
export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

export const JOB_SOURCES = ['LinkedIn', 'Naukri', 'Company Website', 'Referral', 'Other'] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

export const WORK_MODES = ['On-site', 'Hybrid', 'Remote', 'Unspecified'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const COMMUNICATION_TYPES = ['Email', 'Call', 'Interview', 'General'] as const;
export type CommunicationType = (typeof COMMUNICATION_TYPES)[number];

export const HISTORY_EVENT_TYPES = ['Created', 'StatusChanged', 'StageChanged'] as const;
export type HistoryEventType = (typeof HISTORY_EVENT_TYPES)[number];

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  linkedinUrl: string | null;
  naukriUrl: string | null;
  preferredLocations: string[];
  targetRoles: string[];
  skills: string[];
  experienceYears: number | null;
  expectedSalary: number | null;
  noticePeriod: string | null;
  resumeName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Job {
  id: string;
  externalJobId: string | null;
  title: string;
  company: string;
  location: string;
  description: string;
  source: JobSource;
  applicationUrl: string | null;
  workMode: WorkMode;
  experienceMin: number | null;
  experienceMax: number | null;
  salaryText: string | null;
  skills: string[];
  postedAt: string | null;
  discoveredAt: string;
  isDemo: boolean;
}

export interface Application {
  id: string;
  userId: string;
  jobId: string | null;
  title: string;
  company: string;
  location: string;
  source: JobSource;
  applicationUrl: string | null;
  description: string;
  status: ApplicationStatus;
  stage: ApplicationStage | null;
  appliedAt: string | null;
  recruiterName: string | null;
  recruiterContact: string | null;
  interviewAt: string | null;
  followUpAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationComment {
  id: string;
  userId: string;
  applicationId: string;
  body: string;
  communicationType: CommunicationType;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationHistoryEntry {
  id: string;
  userId: string;
  applicationId: string;
  eventType: HistoryEventType;
  previousValue: string | null;
  newValue: string | null;
  createdAt: string;
}

/** Input for creating or editing an application. user_id is never accepted from the form. */
export interface ApplicationInput {
  title: string;
  company: string;
  location: string;
  source: JobSource;
  applicationUrl: string | null;
  description: string;
  status: ApplicationStatus;
  stage: ApplicationStage | null;
  appliedAt: string | null;
  recruiterName: string | null;
  recruiterContact: string | null;
  interviewAt: string | null;
  followUpAt: string | null;
  jobId?: string | null;
}
