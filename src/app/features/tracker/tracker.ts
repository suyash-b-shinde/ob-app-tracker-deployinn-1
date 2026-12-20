import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApplicationService } from '../../core/data/services';
import { friendlyError } from '../../core/data/errors';
import {
  EMPTY_TRACKER_FILTERS,
  SortKey,
  TrackerFilters,
  canMoveTo,
  filterApplications,
  groupByStatus,
  isSubmitted,
  sortApplications,
} from '../../core/logic/tracker-logic';
import {
  APPLICATION_STATUSES,
  Application,
  ApplicationStatus,
  JOB_SOURCES,
} from '../../core/models';
import { ConfirmComponent, NotifyService, StageBadgeComponent, StatusBadgeComponent } from '../../shared/ui';
import { ApplicationDetailComponent } from './application-detail';
import { ApplicationFormComponent } from './application-form';

type View = 'kanban' | 'table';

@Component({
  selector: 'app-tracker',
  imports: [
    FormsModule,
    DatePipe,
    RouterLink,
    StatusBadgeComponent,
    StageBadgeComponent,
    ConfirmComponent,
    ApplicationDetailComponent,
    ApplicationFormComponent,
  ],
  template: `
    <div class="page-head">
      <div>
        <h1>Application tracker</h1>
        <p class="muted">Kanban and table show the same records. Change status by dragging a card, or with the status menu on each card.</p>
      </div>
      <div class="btn-row">
        <div class="segmented" role="group" aria-label="View">
          <button type="button" [attr.aria-pressed]="view() === 'kanban'" (click)="view.set('kanban')">Kanban</button>
          <button type="button" [attr.aria-pressed]="view() === 'table'" (click)="view.set('table')">Table</button>
        </div>
        <button type="button" class="btn btn-primary" (click)="openForm(null)">Add application</button>
      </div>
    </div>

    @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }

    <form class="card toolbar" role="search" (submit)="$event.preventDefault()" aria-label="Filter applications">
      <div class="field search">
        <label for="t-q">Search title, company or city</label>
        <input id="t-q" type="search" [ngModel]="filters().search" (ngModelChange)="patch({ search: $event })" name="q" />
      </div>
      <div class="field">
        <label for="t-company">Company</label>
        <input id="t-company" [ngModel]="filters().company" (ngModelChange)="patch({ company: $event })" name="company" />
      </div>
      <div class="field">
        <label for="t-city">City</label>
        <input id="t-city" [ngModel]="filters().city" (ngModelChange)="patch({ city: $event })" name="city" />
      </div>
      <div class="field">
        <label for="t-source">Source</label>
        <select id="t-source" [ngModel]="filters().source" (ngModelChange)="patch({ source: $event })" name="source">
          <option value="">Any</option>
          @for (s of sources; track s) { <option [value]="s">{{ s }}</option> }
        </select>
      </div>
      <div class="field">
        <label for="t-status">Status</label>
        <select id="t-status" [ngModel]="filters().status" (ngModelChange)="patch({ status: $event })" name="status">
          <option value="">Any</option>
          @for (s of statuses; track s) { <option [value]="s">{{ s }}</option> }
        </select>
      </div>
      <div class="field">
        <label for="t-stage">Stage</label>
        <select id="t-stage" [ngModel]="filters().stage" (ngModelChange)="patch({ stage: $event })" name="stage">
          <option value="">Any</option>
          @for (s of stageOptions; track s) { <option [value]="s">{{ s }}</option> }
        </select>
      </div>
      <div class="field">
        <label for="t-from">Date from</label>
        <input id="t-from" type="date" [ngModel]="filters().dateFrom" (ngModelChange)="patch({ dateFrom: $event })" name="from" />
      </div>
      <div class="field">
        <label for="t-to">Date to</label>
        <input id="t-to" type="date" [ngModel]="filters().dateTo" (ngModelChange)="patch({ dateTo: $event })" name="to" />
      </div>
      <div class="field">
        <label for="t-sort">Sort</label>
        <select id="t-sort" [ngModel]="sortKey()" (ngModelChange)="sortKey.set($event)" name="sort">
          <option value="activity">Newest activity</option>
          <option value="applied">Application date</option>
          <option value="company">Company A–Z</option>
        </select>
      </div>
      <div class="field" style="flex:0 0 auto; flex-direction:row; align-items:center; gap:0.5rem">
        <label class="inline-check"><input type="checkbox" [ngModel]="submittedOnly()" (ngModelChange)="submittedOnly.set($event)" name="submitted" /> Submitted only</label>
        <button type="button" class="btn btn-sm" (click)="clearFilters()">Clear</button>
      </div>
    </form>

    @if (loading()) {
      <div class="card empty">Loading applications…</div>
    } @else if (apps().length === 0) {
      <div class="card empty">
        <p>No applications yet.</p>
        <p class="small">Save a job from <a routerLink="/jobs">Jobs</a>, or add one manually.</p>
        <button type="button" class="btn btn-primary" (click)="openForm(null)">Add your first application</button>
      </div>
    } @else if (filtered().length === 0) {
      <div class="card empty">No applications match these filters.</div>
    } @else if (view() === 'kanban') {
      <div class="kanban" role="list" aria-label="Applications by status">
        @for (col of columns(); track col.status) {
          <section
            class="kanban-col"
            role="listitem"
            [class.drop-target]="dropTarget() === col.status"
            (dragover)="onDragOver($event, col.status)"
            (dragleave)="dropTarget.set(null)"
            (drop)="onDrop($event, col.status)"
            [attr.aria-label]="col.status + ', ' + col.items.length + ' applications'"
          >
            <h3>
              <app-status-badge [status]="col.status" />
              <span class="small muted">{{ col.items.length }}</span>
            </h3>
            @for (a of col.items; track a.id) {
              <article class="kanban-card" draggable="true" (dragstart)="onDragStart($event, a)" (dragend)="dragId.set(null)" [class.dragging]="dragId() === a.id">
                <button type="button" class="title" (click)="openDetail(a.id)">{{ a.title }}</button>
                <div class="small muted">{{ a.company }} · {{ a.location }}</div>
                <div class="small muted">{{ a.source }}@if (a.appliedAt) { · Applied {{ a.appliedAt | date: 'd MMM' }} }</div>
                @if (a.stage) { <div style="margin-top:0.3rem"><app-stage-badge [stage]="a.stage" /></div> }
                <label class="sr-only" [attr.for]="'mv-' + a.id">Status for {{ a.title }}</label>
                <select [id]="'mv-' + a.id" [ngModel]="a.status" (ngModelChange)="moveTo(a, $event)" name="mv">
                  @for (s of statuses; track s) { <option [value]="s">{{ s }}</option> }
                </select>
              </article>
            }
            @if (col.items.length === 0) { <p class="small muted">Drop cards here</p> }
          </section>
        }
      </div>
    } @else {
      <div class="table-wrap">
        <table>
          <caption class="sr-only">Applications table, {{ filtered().length }} rows</caption>
          <thead>
            <tr>
              <th scope="col">Role and company</th>
              <th scope="col">City</th>
              <th scope="col">Source</th>
              <th scope="col">Status</th>
              <th scope="col">Stage</th>
              <th scope="col">Applied</th>
              <th scope="col">Last activity</th>
              <th scope="col"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            @for (a of filtered(); track a.id) {
              <tr>
                <td><button type="button" class="btn btn-ghost btn-sm" style="padding:0;font-weight:600" (click)="openDetail(a.id)">{{ a.title }}</button><div class="sub">{{ a.company }}</div></td>
                <td>{{ a.location }}</td>
                <td>{{ a.source }}</td>
                <td><app-status-badge [status]="a.status" /></td>
                <td>@if (a.stage) { <app-stage-badge [stage]="a.stage" /> } @else { <span class="muted">—</span> }</td>
                <td>{{ a.appliedAt ? (a.appliedAt | date: 'd MMM y') : 'Not submitted' }}</td>
                <td>{{ a.updatedAt | date: 'd MMM y, h:mm a' }}</td>
                <td>
                  <div class="btn-row" style="gap:0.3rem; flex-wrap:nowrap">
                    <button type="button" class="btn btn-sm" (click)="openForm(a)">Edit</button>
                    <button type="button" class="btn btn-sm btn-danger" (click)="pendingDelete.set(a)">Delete</button>
                  </div>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    @if (openedApp(); as app) {
      <app-application-detail
        [application]="app"
        (changed)="replace($event)"
        (deleted)="removeLocal($event)"
        (edit)="openForm(app); openId.set(null)"
        (closed)="openId.set(null)"
      />
    }

    @if (formOpen()) {
      <app-application-form
        [app]="editing()"
        [existing]="apps()"
        (saved)="onSaved($event)"
        (cancelled)="closeForm()"
      />
    }

    @if (pendingDelete(); as a) {
      <app-confirm
        title="Delete this application?"
        [message]="'Delete ' + a.title + ' at ' + a.company + '? Its notes and history will be removed too.'"
        confirmLabel="Delete"
        (confirmed)="deleteFromTable(a)"
        (cancelled)="pendingDelete.set(null)"
      />
    }
  `,
})
export class TrackerComponent {
  private readonly service = inject(ApplicationService);
  private readonly notify = inject(NotifyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly sources = JOB_SOURCES;
  readonly statuses = APPLICATION_STATUSES;
  readonly stageOptions = [
    'Awaiting response',
    'Shortlisted',
    'Assessment',
    'Technical interview',
    'HR interview',
    'Offer received',
  ] as const;

  readonly view = signal<View>('kanban');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly apps = signal<Application[]>([]);
  readonly filters = signal<TrackerFilters>({ ...EMPTY_TRACKER_FILTERS });
  readonly sortKey = signal<SortKey>('activity');
  readonly submittedOnly = signal(false);
  readonly dragId = signal<string | null>(null);
  readonly dropTarget = signal<ApplicationStatus | null>(null);
  readonly openId = signal<string | null>(null);
  readonly formOpen = signal(false);
  readonly editing = signal<Application | null>(null);
  readonly pendingDelete = signal<Application | null>(null);

  readonly filtered = computed(() => {
    const base = filterApplications(this.apps(), this.filters());
    const submitted = this.submittedOnly() ? base.filter(isSubmitted) : base;
    return sortApplications(submitted, this.sortKey());
  });

  readonly columns = computed(() => {
    const groups = groupByStatus(this.filtered());
    return APPLICATION_STATUSES.map((status) => ({ status, items: groups[status] }));
  });

  readonly openedApp = computed(() => this.apps().find((a) => a.id === this.openId()) ?? null);

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const status = params.get('status') as ApplicationStatus | null;
      this.filters.update((f) => ({
        ...f,
        status: status && (APPLICATION_STATUSES as readonly string[]).includes(status) ? status : '',
      }));
      this.submittedOnly.set(params.get('submitted') === '1');
      if (params.get('add') === '1') this.openForm(null);
      const open = params.get('open');
      if (open) this.openId.set(open);
    });
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.apps.set(await this.service.list());
    } catch (e) {
      this.error.set(friendlyError(e));
    } finally {
      this.loading.set(false);
    }
  }

  patch(change: Partial<TrackerFilters>): void {
    this.filters.update((f) => ({ ...f, ...change }));
  }

  clearFilters(): void {
    this.filters.set({ ...EMPTY_TRACKER_FILTERS });
    this.submittedOnly.set(false);
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  openDetail(id: string): void {
    this.openId.set(id);
  }

  openForm(app: Application | null): void {
    this.editing.set(app);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.editing.set(null);
  }

  onSaved(app: Application): void {
    const exists = this.apps().some((a) => a.id === app.id);
    this.apps.update((list) => (exists ? list.map((a) => (a.id === app.id ? app : a)) : [app, ...list]));
    this.closeForm();
  }

  replace(app: Application): void {
    this.apps.update((list) => list.map((a) => (a.id === app.id ? app : a)));
  }

  removeLocal(id: string): void {
    this.apps.update((list) => list.filter((a) => a.id !== id));
    this.openId.set(null);
  }

  async deleteFromTable(app: Application): Promise<void> {
    this.pendingDelete.set(null);
    try {
      await this.service.delete(app.id);
      this.removeLocal(app.id);
      this.notify.success('Application deleted.');
    } catch (e) {
      this.notify.error(friendlyError(e));
    }
  }

  async moveTo(app: Application, next: ApplicationStatus): Promise<void> {
    if (next === app.status) return;
    const rule = canMoveTo(app, next);
    if (!rule.ok) {
      this.notify.error(rule.reason ?? 'That move is not allowed.');
      return;
    }
    try {
      const updated = await this.service.setStatus(app, next, next === 'Saved' ? null : app.stage);
      this.replace(updated);
      this.notify.success(`${app.title} moved to ${next}.`);
    } catch (e) {
      this.notify.error(friendlyError(e));
    }
  }

  onDragStart(event: DragEvent, app: Application): void {
    this.dragId.set(app.id);
    event.dataTransfer?.setData('text/plain', app.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(event: DragEvent, status: ApplicationStatus): void {
    if (!this.dragId()) return;
    event.preventDefault();
    this.dropTarget.set(status);
  }

  onDrop(event: DragEvent, status: ApplicationStatus): void {
    event.preventDefault();
    this.dropTarget.set(null);
    const id = this.dragId() ?? event.dataTransfer?.getData('text/plain');
    this.dragId.set(null);
    const app = this.apps().find((a) => a.id === id);
    if (app) this.moveTo(app, status);
  }

}
