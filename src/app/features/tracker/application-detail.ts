import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApplicationService } from '../../core/data/services';
import { friendlyError } from '../../core/data/errors';
import { canMoveTo } from '../../core/logic/tracker-logic';
import {
  APPLICATION_STAGES,
  APPLICATION_STATUSES,
  Application,
  ApplicationComment,
  ApplicationHistoryEntry,
  ApplicationStage,
  ApplicationStatus,
  COMMUNICATION_TYPES,
  CommunicationType,
} from '../../core/models';
import { fromLocalInput, toLocalInput } from '../../shared/datetime';
import {
  ConfirmComponent,
  ModalComponent,
  NotifyService,
  StageBadgeComponent,
  StatusBadgeComponent,
} from '../../shared/ui';
import { applicationToInput } from './application-form';

@Component({
  selector: 'app-application-detail',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    DatePipe,
    ModalComponent,
    ConfirmComponent,
    StatusBadgeComponent,
    StageBadgeComponent,
  ],
  template: `
    <app-modal variant="drawer" [title]="application().title" (closed)="closed.emit()">
      <p class="muted" style="margin-top:-0.5rem">{{ application().company }} · {{ application().location }} · {{ application().source }}</p>

      <div class="btn-row" style="margin-bottom:0.75rem">
        <app-status-badge [status]="application().status" />
        <app-stage-badge [stage]="application().stage" />
        @if (application().appliedAt) { <span class="small muted">Applied {{ application().appliedAt | date: 'd MMM y' }}</span> }
        @else { <span class="small muted">Not submitted yet</span> }
      </div>

      @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }

      <div class="form-grid">
        <div class="field">
          <label for="d-status">Status</label>
          <select id="d-status" [ngModel]="application().status" (ngModelChange)="changeStatus($event)" name="status">
            @for (s of statuses; track s) { <option [value]="s">{{ s }}</option> }
          </select>
        </div>
        <div class="field">
          <label for="d-stage">Stage</label>
          <select id="d-stage" [ngModel]="application().stage" (ngModelChange)="changeStage($event)" name="stage" [disabled]="application().status === 'Saved'">
            <option [ngValue]="null">No stage yet</option>
            @for (s of stages; track s) { <option [value]="s">{{ s }}</option> }
          </select>
        </div>
      </div>

      <p class="small" style="margin-top:0.75rem">
        @if (application().applicationUrl) {
          <a [href]="application().applicationUrl!" target="_blank" rel="noopener noreferrer">Open original listing (new tab)</a>
        } @else {
          <span class="muted">No application link recorded.</span>
        }
      </p>

      <h3 style="margin-top:1rem">Schedule and recruiter</h3>
      <form [formGroup]="details" (ngSubmit)="saveDetails()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="d-interview">Interview date/time</label>
            <input id="d-interview" type="datetime-local" formControlName="interviewAt" />
          </div>
          <div class="field">
            <label for="d-follow">Follow-up date/time</label>
            <input id="d-follow" type="datetime-local" formControlName="followUpAt" />
          </div>
          <div class="field">
            <label for="d-rname">Recruiter name</label>
            <input id="d-rname" formControlName="recruiterName" />
          </div>
          <div class="field">
            <label for="d-rcontact">Recruiter contact</label>
            <input id="d-rcontact" formControlName="recruiterContact" />
          </div>
        </div>
        <div class="btn-row" style="margin-top:0.6rem">
          <button type="submit" class="btn btn-primary btn-sm" [disabled]="busy()">Save schedule and contact</button>
          <button type="button" class="btn btn-sm" (click)="emitEdit()">Edit all details</button>
          <button type="button" class="btn btn-sm btn-danger" (click)="confirmDelete.set(true)">Delete application</button>
        </div>
      </form>

      <h3 style="margin-top:1.25rem">Comments and notes</h3>
      <form [formGroup]="commentForm" (ngSubmit)="addComment()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="c-type">Type</label>
            <select id="c-type" formControlName="type">
              @for (t of commTypes; track t) { <option [value]="t">{{ t }}</option> }
            </select>
          </div>
          <div class="field wide">
            <label for="c-body">Note <span class="hint">(e.g. summary of an email, call or interview)</span></label>
            <textarea id="c-body" formControlName="body" maxlength="5000"></textarea>
          </div>
        </div>
        <div class="btn-row" style="margin-top:0.5rem">
          <button type="submit" class="btn btn-sm btn-primary" [disabled]="commentForm.invalid || busy()">Add note</button>
        </div>
      </form>

      @if (comments().length === 0) { <p class="muted small" style="margin-top:0.75rem">No notes yet.</p> }
      @for (c of comments(); track c.id) {
        <div class="comment">
          @if (editingId() === c.id) {
            <label class="sr-only" [attr.for]="'edit-' + c.id">Edit note</label>
            <textarea [id]="'edit-' + c.id" [value]="editBody()" (input)="editBody.set($any($event.target).value)" maxlength="5000"></textarea>
            <div class="btn-row" style="margin-top:0.4rem">
              <select [value]="editType()" (change)="editType.set($any($event.target).value)" aria-label="Note type">
                @for (t of commTypes; track t) { <option [value]="t">{{ t }}</option> }
              </select>
              <button type="button" class="btn btn-sm btn-primary" (click)="saveComment(c)">Save note</button>
              <button type="button" class="btn btn-sm" (click)="editingId.set(null)">Cancel</button>
            </div>
          } @else {
            <div class="comment-head">
              <span>{{ c.communicationType }} · {{ c.createdAt | date: 'd MMM y, h:mm a' }}</span>
              <span class="btn-row" style="gap:0.3rem">
                <button type="button" class="btn btn-ghost btn-sm" (click)="startEdit(c)">Edit</button>
                <button type="button" class="btn btn-ghost btn-sm" (click)="pendingDeleteComment.set(c)">Delete</button>
              </span>
            </div>
            <div style="white-space:pre-wrap">{{ c.body }}</div>
          }
        </div>
      }

      <h3 style="margin-top:1.25rem">Status history</h3>
      <p class="small muted">Recorded automatically when status or stage changes. Read-only.</p>
      @if (history().length === 0) { <p class="muted small">No changes recorded yet.</p> }
      <ol class="timeline">
        @for (h of history(); track h.id) {
          <li>
            <div class="small muted">{{ h.createdAt | date: 'd MMM y, h:mm a' }}</div>
            @if (h.eventType === 'Created') { Created as <strong>{{ h.newValue }}</strong> }
            @else if (h.eventType === 'StatusChanged') { Status: {{ h.previousValue }} → <strong>{{ h.newValue }}</strong> }
            @else { Stage: {{ h.previousValue ?? 'none' }} → <strong>{{ h.newValue ?? 'none' }}</strong> }
          </li>
        }
      </ol>
    </app-modal>

    @if (confirmDelete()) {
      <app-confirm
        title="Delete this application?"
        message="This removes the application, its notes and its history. This cannot be undone."
        confirmLabel="Delete"
        (confirmed)="deleteApplication()"
        (cancelled)="confirmDelete.set(false)"
      />
    }
    @if (pendingDeleteComment(); as c) {
      <app-confirm
        title="Delete this note?"
        message="This note will be removed permanently."
        confirmLabel="Delete note"
        (confirmed)="deleteComment(c)"
        (cancelled)="pendingDeleteComment.set(null)"
      />
    }
  `,
})
export class ApplicationDetailComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(ApplicationService);
  private readonly notify = inject(NotifyService);

  readonly application = input.required<Application>();
  readonly changed = output<Application>();
  readonly deleted = output<string>();
  readonly edit = output<void>();
  readonly closed = output<void>();

  readonly statuses = APPLICATION_STATUSES;
  readonly stages = APPLICATION_STAGES;
  readonly commTypes = COMMUNICATION_TYPES;

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly comments = signal<ApplicationComment[]>([]);
  readonly history = signal<ApplicationHistoryEntry[]>([]);
  readonly confirmDelete = signal(false);
  readonly pendingDeleteComment = signal<ApplicationComment | null>(null);
  readonly editingId = signal<string | null>(null);
  readonly editBody = signal('');
  readonly editType = signal<CommunicationType>('General');

  readonly details = this.fb.nonNullable.group({
    interviewAt: [''],
    followUpAt: [''],
    recruiterName: ['', Validators.maxLength(120)],
    recruiterContact: ['', Validators.maxLength(200)],
  });

  readonly commentForm = this.fb.nonNullable.group({
    type: ['General' as CommunicationType],
    body: ['', [Validators.required, Validators.maxLength(5000)]],
  });

  ngOnInit(): void {
    const a = this.application();
    this.details.patchValue({
      interviewAt: toLocalInput(a.interviewAt),
      followUpAt: toLocalInput(a.followUpAt),
      recruiterName: a.recruiterName ?? '',
      recruiterContact: a.recruiterContact ?? '',
    });
    this.loadSide();
  }

  async loadSide(): Promise<void> {
    try {
      const id = this.application().id;
      const [comments, history] = await Promise.all([this.service.comments(id), this.service.history(id)]);
      this.comments.set(comments);
      this.history.set(history);
    } catch (e) {
      this.error.set(friendlyError(e));
    }
  }

  async changeStatus(next: ApplicationStatus): Promise<void> {
    const app = this.application();
    if (next === app.status) return;
    const rule = canMoveTo(app, next);
    if (!rule.ok) {
      this.error.set(rule.reason ?? 'That move is not allowed.');
      return;
    }
    await this.run(async () => {
      const updated = await this.service.setStatus(app, next, next === 'Saved' ? null : app.stage);
      this.changed.emit(updated);
      this.notify.success(`Status set to ${next}.`);
      await this.loadSide();
    });
  }

  async changeStage(stage: ApplicationStage | null): Promise<void> {
    const app = this.application();
    if (stage === app.stage) return;
    await this.run(async () => {
      const updated = await this.service.setStage(app, stage);
      this.changed.emit(updated);
      this.notify.success('Stage updated.');
      await this.loadSide();
    });
  }

  async saveDetails(): Promise<void> {
    const app = this.application();
    const v = this.details.getRawValue();
    await this.run(async () => {
      const updated = await this.service.update(app.id, {
        ...applicationToInput(app),
        interviewAt: fromLocalInput(v.interviewAt),
        followUpAt: fromLocalInput(v.followUpAt),
        recruiterName: v.recruiterName || null,
        recruiterContact: v.recruiterContact || null,
      });
      this.changed.emit(updated);
      this.notify.success('Schedule and contact saved.');
    });
  }

  async addComment(): Promise<void> {
    this.commentForm.markAllAsTouched();
    if (this.commentForm.invalid) return;
    const v = this.commentForm.getRawValue();
    await this.run(async () => {
      const c = await this.service.addComment(this.application().id, v.body, v.type);
      this.comments.update((list) => [c, ...list]);
      this.commentForm.reset({ type: v.type, body: '' });
      this.notify.success('Note added.');
    });
  }

  startEdit(c: ApplicationComment): void {
    this.editingId.set(c.id);
    this.editBody.set(c.body);
    this.editType.set(c.communicationType);
  }

  async saveComment(c: ApplicationComment): Promise<void> {
    if (!this.editBody().trim()) {
      this.error.set('A note cannot be empty.');
      return;
    }
    await this.run(async () => {
      const updated = await this.service.updateComment(c.id, this.editBody(), this.editType());
      this.comments.update((list) => list.map((x) => (x.id === c.id ? updated : x)));
      this.editingId.set(null);
      this.notify.success('Note updated.');
    });
  }

  async deleteComment(c: ApplicationComment): Promise<void> {
    this.pendingDeleteComment.set(null);
    await this.run(async () => {
      await this.service.deleteComment(c.id);
      this.comments.update((list) => list.filter((x) => x.id !== c.id));
      this.notify.success('Note deleted.');
    });
  }

  async deleteApplication(): Promise<void> {
    this.confirmDelete.set(false);
    const id = this.application().id;
    await this.run(async () => {
      await this.service.delete(id);
      this.deleted.emit(id);
      this.notify.success('Application deleted.');
    });
  }

  emitEdit(): void {
    this.edit.emit();
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await fn();
    } catch (e) {
      this.error.set(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
}
