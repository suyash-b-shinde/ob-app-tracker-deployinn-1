import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApplicationService, JobService } from '../../core/data/services';
import { friendlyError } from '../../core/data/errors';
import {
  EMPTY_JOB_FILTERS,
  JobFilters,
  MAHARASHTRA_CITIES,
  filterJobs,
} from '../../core/logic/tracker-logic';
import { APPLICATION_STATUSES, Application, JOB_SOURCES, Job, WORK_MODES } from '../../core/models';
import { ConfirmComponent, ModalComponent, NotifyService, StatusBadgeComponent } from '../../shared/ui';

@Component({
  selector: 'app-jobs',
  imports: [FormsModule, DatePipe, ModalComponent, ConfirmComponent, StatusBadgeComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Job listings</h1>
        <p class="muted">Maharashtra AI and ML roles. Save a job, then confirm once you have applied.</p>
      </div>
    </div>

    <div class="banner banner-warn" role="note">
      <strong>Demo data.</strong> These are sample listings for practice. They are not verified, and they are not currently open
      vacancies. Demo listings have no application link.
    </div>

    @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }

    <form class="card toolbar" role="search" (submit)="$event.preventDefault()" aria-label="Filter job listings">
      <div class="field search">
        <label for="q">Search title, company or skill</label>
        <input id="q" type="search" [ngModel]="filters().search" (ngModelChange)="patch({ search: $event })" name="q" />
      </div>
      <div class="field">
        <label for="city">City <span class="hint">(blank = All Maharashtra)</span></label>
        <input id="city" list="cities" [ngModel]="filters().city" (ngModelChange)="patch({ city: $event })" name="city" placeholder="All Maharashtra" />
        <datalist id="cities">
          @for (c of cities; track c) { <option [value]="c"></option> }
        </datalist>
      </div>
      <div class="field">
        <label for="minexp">Min experience (yrs)</label>
        <input id="minexp" type="number" min="0" [ngModel]="filters().minExperience" (ngModelChange)="patch({ minExperience: num($event) })" name="minexp" />
      </div>
      <div class="field">
        <label for="maxexp">Max experience (yrs)</label>
        <input id="maxexp" type="number" min="0" [ngModel]="filters().maxExperience" (ngModelChange)="patch({ maxExperience: num($event) })" name="maxexp" />
      </div>
      <div class="field">
        <label for="source">Source</label>
        <select id="source" [ngModel]="filters().source" (ngModelChange)="patch({ source: $event })" name="source">
          <option value="">Any source</option>
          @for (s of sources; track s) { <option [value]="s">{{ s }}</option> }
        </select>
      </div>
      <div class="field">
        <label for="mode">Work mode</label>
        <select id="mode" [ngModel]="filters().workMode" (ngModelChange)="patch({ workMode: $event })" name="mode">
          <option value="">Any mode</option>
          @for (m of workModes; track m) { <option [value]="m">{{ m }}</option> }
        </select>
      </div>
      <div class="field">
        <label for="posted">Posted</label>
        <select id="posted" [ngModel]="filters().postedWithinDays" (ngModelChange)="patch({ postedWithinDays: +$event })" name="posted">
          <option [value]="0">Any time</option>
          <option [value]="7">Last 7 days</option>
          <option [value]="30">Last 30 days</option>
        </select>
      </div>
      <div class="field" style="flex:0 0 auto">
        <button type="button" class="btn" (click)="reset()">Clear filters</button>
      </div>
    </form>

    @if (loading()) {
      <div class="card empty">Loading listings…</div>
    } @else if (results().length === 0) {
      <div class="card empty">No listings match these filters. Try clearing a filter.</div>
    } @else {
      <p class="small muted" role="status">{{ results().length }} of {{ jobs().length }} demo listings</p>
      <div class="grid grid-2">
        @for (job of results(); track job.id) {
          <article class="card job-card" [attr.aria-label]="job.title + ' at ' + job.company">
            <div class="btn-row" style="justify-content:space-between">
              <div>
                <h2 style="margin:0">{{ job.title }}</h2>
                <div class="muted">{{ job.company }}</div>
              </div>
              <div class="btn-row" style="gap:0.3rem">
                <span class="badge badge-demo">Demo</span>
                @if (trackedFor(job); as app) { <app-status-badge [status]="app.status" /> }
              </div>
            </div>

            <div class="job-meta">
              <span>📍 {{ job.location }}</span>
              <span>{{ job.workMode }}</span>
              <span>{{ experienceLabel(job) }}</span>
              <span>{{ job.salaryText ?? 'Salary not disclosed' }}</span>
              <span>Source: {{ job.source }}</span>
              @if (job.postedAt) { <span>Posted {{ job.postedAt | date: 'd MMM y' }}</span> }
            </div>

            <div class="chips" aria-label="Required skills">
              @for (s of job.skills; track s) { <span class="chip">{{ s }}</span> }
            </div>

            <div class="btn-row" style="margin-top:auto">
              <button type="button" class="btn btn-sm" (click)="details.set(job)">View details</button>
              @if (canSave(job)) {
                @if (trackedFor(job)) {
                  <button type="button" class="btn btn-sm" (click)="unsave(job)">Remove from saved</button>
                } @else {
                  <button type="button" class="btn btn-sm" (click)="save(job)" [disabled]="busyId() === job.id">Save job</button>
                }
              }
              @if (job.applicationUrl) {
                <a class="btn btn-sm" [href]="job.applicationUrl" target="_blank" rel="noopener noreferrer">Open original (new tab)</a>
              } @else {
                <button type="button" class="btn btn-sm" disabled aria-describedby="nolink">No application link (demo)</button>
              }
              @if (!isSubmitted(job)) {
                <button type="button" class="btn btn-sm btn-primary" (click)="confirming.set(job)">I applied</button>
              }
            </div>
          </article>
        }
      </div>
    }

    @if (details(); as job) {
      <app-modal [title]="job.title + ' · ' + job.company" (closed)="details.set(null)">
        <p><span class="badge badge-demo">Demo listing</span> {{ job.location }} · {{ job.workMode }} · {{ experienceLabel(job) }}</p>
        <p>{{ job.description }}</p>
        <p class="small muted">Skills: {{ job.skills.join(', ') }}</p>
        <p class="small muted">Source: {{ job.source }} · {{ job.salaryText ?? 'Salary not disclosed' }}</p>
        <div class="modal-actions">
          <button type="button" class="btn" (click)="details.set(null)">Close</button>
        </div>
      </app-modal>
    }

    @if (confirming(); as job) {
      <app-confirm
        title="Confirm your application"
        [message]="confirmMessage(job)"
        confirmLabel="Yes, I applied"
        [danger]="false"
        (confirmed)="confirmApplied(job)"
        (cancelled)="confirming.set(null)"
      />
    }
    <span id="nolink" class="sr-only">This listing is demo data and has no external link.</span>
  `,
})
export class JobsComponent {
  private readonly jobService = inject(JobService);
  private readonly appService = inject(ApplicationService);
  private readonly notify = inject(NotifyService);

  readonly cities = MAHARASHTRA_CITIES;
  readonly sources = JOB_SOURCES;
  readonly workModes = WORK_MODES;
  readonly statuses = APPLICATION_STATUSES;

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly jobs = signal<Job[]>([]);
  readonly apps = signal<Application[]>([]);
  readonly filters = signal<JobFilters>({ ...EMPTY_JOB_FILTERS });
  readonly details = signal<Job | null>(null);
  readonly confirming = signal<Job | null>(null);
  readonly busyId = signal<string | null>(null);

  private readonly now = new Date();
  private readonly trackedByJob = computed(() => {
    const map = new Map<string, Application>();
    for (const a of this.apps()) if (a.jobId) map.set(a.jobId, a);
    return map;
  });

  readonly results = computed(() => filterJobs(this.jobs(), this.filters(), this.now));

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [jobs, apps] = await Promise.all([this.jobService.listApproved(), this.appService.list()]);
      this.jobs.set(jobs);
      this.apps.set(apps);
    } catch (e) {
      this.error.set(friendlyError(e));
    } finally {
      this.loading.set(false);
    }
  }

  patch(change: Partial<JobFilters>): void {
    this.filters.update((f) => ({ ...f, ...change }));
  }

  reset(): void {
    this.filters.set({ ...EMPTY_JOB_FILTERS });
  }

  num(value: unknown): number | null {
    const n = Number(value);
    return value === '' || value === null || Number.isNaN(n) ? null : n;
  }

  trackedFor(job: Job): Application | undefined {
    return this.trackedByJob().get(job.id);
  }

  confirmMessage(job: Job): string {
    return `Only confirm if you have actually submitted an application for ${job.title} at ${job.company}. This marks it as Applied and records today's date.`;
  }

  isSubmitted(job: Job): boolean {
    return !!this.trackedFor(job)?.appliedAt;
  }

  canSave(job: Job): boolean {
    const app = this.trackedFor(job);
    return !app || app.status === 'Saved';
  }

  experienceLabel(job: Job): string {
    if (job.experienceMin === null && job.experienceMax === null) return 'Experience not stated';
    return `${job.experienceMin ?? 0}–${job.experienceMax ?? '+'} yrs`;
  }

  async save(job: Job): Promise<void> {
    this.busyId.set(job.id);
    try {
      const app = await this.appService.saveJob(job);
      this.apps.update((list) => [app, ...list]);
      this.notify.success(`Saved “${job.title}”.`);
    } catch (e) {
      this.notify.error(friendlyError(e));
    } finally {
      this.busyId.set(null);
    }
  }

  async unsave(job: Job): Promise<void> {
    const app = this.trackedFor(job);
    if (!app) return;
    this.busyId.set(job.id);
    try {
      await this.appService.unsaveJob(app);
      this.apps.update((list) => list.filter((a) => a.id !== app.id));
      this.notify.success('Removed from saved jobs.');
    } catch (e) {
      this.notify.error(friendlyError(e));
    } finally {
      this.busyId.set(null);
    }
  }

  async confirmApplied(job: Job): Promise<void> {
    this.confirming.set(null);
    this.busyId.set(job.id);
    try {
      const existing = this.trackedFor(job);
      const app = existing
        ? await this.appService.setStatus(existing, 'Applied')
        : await this.appService.create({
            title: job.title,
            company: job.company,
            location: job.location,
            source: job.source,
            applicationUrl: job.applicationUrl,
            description: job.description,
            status: 'Applied',
            stage: null,
            appliedAt: new Date().toISOString(),
            recruiterName: null,
            recruiterContact: null,
            interviewAt: null,
            followUpAt: null,
            jobId: job.id,
          });
      this.apps.update((list) => [app, ...list.filter((a) => a.id !== app.id)]);
      this.notify.success(`Marked “${job.title}” as Applied.`);
    } catch (e) {
      this.notify.error(friendlyError(e));
    } finally {
      this.busyId.set(null);
    }
  }
}
