import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApplicationService, JobService } from '../../core/data/services';
import { friendlyError } from '../../core/data/errors';
import { computeDashboardMetrics } from '../../core/logic/tracker-logic';
import type { Application, ApplicationHistoryEntry } from '../../core/models';
import { StatusBadgeComponent } from '../../shared/ui';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, DatePipe, StatusBadgeComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Dashboard</h1>
        <p class="muted">Figures are calculated from your saved records.</p>
      </div>
      <div class="btn-row">
        <a class="btn" routerLink="/jobs">Discover jobs</a>
        <a class="btn btn-primary" routerLink="/tracker" [queryParams]="{ add: 1 }">Add application</a>
      </div>
    </div>

    @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }
    @if (loading()) { <div class="card empty">Loading your dashboard…</div> }

    @if (!loading() && !error()) {
      <section aria-labelledby="metrics-h" class="grid grid-metrics">
        <h2 id="metrics-h" class="sr-only">Key figures</h2>
        <a class="card metric" routerLink="/jobs">
          <div class="muted small">Available job listings</div>
          <div class="value">{{ jobCount() }}</div>
          <div class="small muted">Demo catalogue (not live vacancies)</div>
        </a>
        <a class="card metric" routerLink="/tracker" [queryParams]="{ status: 'Saved' }">
          <div class="muted small">Saved jobs</div>
          <div class="value">{{ metrics().savedJobs }}</div>
          <div class="small muted">Not yet submitted</div>
        </a>
        <a class="card metric" routerLink="/tracker" [queryParams]="{ submitted: 1 }">
          <div class="muted small">Submitted applications</div>
          <div class="value">{{ metrics().submitted }}</div>
          <div class="small muted">Confirmed as applied</div>
        </a>
        <a class="card metric" routerLink="/tracker" [queryParams]="{ status: 'In Progress' }">
          <div class="muted small">In progress</div>
          <div class="value">{{ metrics().inProgress }}</div>
        </a>
        <a class="card metric" routerLink="/tracker" [queryParams]="{ status: 'Selected' }">
          <div class="muted small">Selected</div>
          <div class="value">{{ metrics().selected }}</div>
        </a>
        <a class="card metric" routerLink="/tracker" [queryParams]="{ status: 'Rejected' }">
          <div class="muted small">Rejected</div>
          <div class="value">{{ metrics().rejected }}</div>
        </a>
      </section>

      <div class="grid grid-2 section-gap">
        <section class="card" aria-labelledby="reminders-h">
          <h2 id="reminders-h">Reminders</h2>
          @if (metrics().overdueFollowUps.length) {
            <h3 class="small" style="color:var(--danger)">Overdue follow-ups</h3>
            <ul class="list">
              @for (a of metrics().overdueFollowUps; track a.id) {
                <li><a [routerLink]="['/tracker']" [queryParams]="{ open: a.id }">{{ a.title }} at {{ a.company }}</a>
                  <span class="small" style="color:var(--danger)"> · due {{ a.followUpAt | date: 'd MMM, h:mm a' }}</span></li>
              }
            </ul>
          }
          <h3 class="small">Upcoming follow-ups</h3>
          @if (metrics().upcomingFollowUps.length === 0) { <p class="muted small">No upcoming follow-ups.</p> }
          <ul class="list">
            @for (a of metrics().upcomingFollowUps.slice(0, 5); track a.id) {
              <li><a [routerLink]="['/tracker']" [queryParams]="{ open: a.id }">{{ a.title }} at {{ a.company }}</a>
                <span class="small muted"> · {{ a.followUpAt | date: 'd MMM, h:mm a' }}</span></li>
            }
          </ul>
          <h3 class="small">Upcoming interviews</h3>
          @if (metrics().upcomingInterviews.length === 0) { <p class="muted small">No scheduled interviews.</p> }
          <ul class="list">
            @for (a of metrics().upcomingInterviews.slice(0, 5); track a.id) {
              <li><a [routerLink]="['/tracker']" [queryParams]="{ open: a.id }">{{ a.title }} at {{ a.company }}</a>
                <span class="small muted"> · {{ a.interviewAt | date: 'd MMM, h:mm a' }}</span></li>
            }
          </ul>
        </section>

        <section class="card" aria-labelledby="activity-h">
          <h2 id="activity-h">Recent activity</h2>
          @if (activity().length === 0) {
            <div class="empty">No activity yet. Add an application to start tracking.</div>
          }
          <ul class="list">
            @for (h of activity(); track h.id) {
              <li>
                <div class="small muted">{{ h.createdAt | date: 'd MMM, h:mm a' }}</div>
                <div>
                  <strong>{{ titleFor(h.applicationId) }}</strong>
                  @if (h.eventType === 'Created') { created with status
                    <app-status-badge [status]="$any(h.newValue)" />
                  } @else if (h.eventType === 'StatusChanged') { moved to
                    <app-status-badge [status]="$any(h.newValue)" />
                  } @else { stage changed to <span class="badge badge-stage">{{ h.newValue }}</span> }
                </div>
              </li>
            }
          </ul>
        </section>
      </div>
    }
  `,
})
export class DashboardComponent {
  private readonly applications = inject(ApplicationService);
  private readonly jobs = inject(JobService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly apps = signal<Application[]>([]);
  readonly activity = signal<ApplicationHistoryEntry[]>([]);
  readonly jobCount = signal(0);
  readonly now = signal(new Date());

  readonly metrics = computed(() => computeDashboardMetrics(this.apps(), this.now()));
  private readonly titles = computed(() => new Map(this.apps().map((a) => [a.id, `${a.title} · ${a.company}`])));

  constructor() {
    this.load();
  }

  titleFor(applicationId: string): string {
    return this.titles().get(applicationId) ?? 'Removed application';
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.now.set(new Date());
    try {
      const [apps, jobs, history] = await Promise.all([
        this.applications.list(),
        this.jobs.listApproved(),
        this.applications.recentHistory(10),
      ]);
      this.apps.set(apps);
      this.jobCount.set(jobs.length);
      this.activity.set(history);
    } catch (e) {
      this.error.set(friendlyError(e));
    } finally {
      this.loading.set(false);
    }
  }
}
