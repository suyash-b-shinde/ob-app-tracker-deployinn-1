import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApplicationService } from '../../core/data/services';
import { friendlyError } from '../../core/data/errors';
import { MAHARASHTRA_CITIES, findDuplicate } from '../../core/logic/tracker-logic';
import {
  APPLICATION_STAGES,
  APPLICATION_STATUSES,
  Application,
  ApplicationInput,
  ApplicationStage,
  ApplicationStatus,
  JOB_SOURCES,
} from '../../core/models';
import { fromLocalInput, toLocalInput } from '../../shared/datetime';
import { ModalComponent, NotifyService } from '../../shared/ui';

export function applicationToInput(app: Application): ApplicationInput {
  return {
    title: app.title,
    company: app.company,
    location: app.location,
    source: app.source,
    applicationUrl: app.applicationUrl,
    description: app.description,
    status: app.status,
    stage: app.stage,
    appliedAt: app.appliedAt,
    recruiterName: app.recruiterName,
    recruiterContact: app.recruiterContact,
    interviewAt: app.interviewAt,
    followUpAt: app.followUpAt,
    jobId: app.jobId,
  };
}

/**
 * Create or edit form. user_id is never part of the form; the service takes it from the session.
 */
@Component({
  selector: 'app-application-form',
  imports: [ReactiveFormsModule, ModalComponent],
  template: `
    <app-modal [title]="app() ? 'Edit application' : 'Add application'" (closed)="cancelled.emit()">
      @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }
      @if (duplicate(); as d) {
        <div class="banner banner-warn" role="alert">
          This link is already tracked as “{{ d.title }}” at {{ d.company }}. Edit that record instead.
        </div>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="f-title">Job title *</label>
            <input id="f-title" formControlName="title" autocomplete="off" />
            @if (invalid('title')) { <span class="field-error">Job title is required.</span> }
          </div>
          <div class="field">
            <label for="f-company">Company *</label>
            <input id="f-company" formControlName="company" autocomplete="off" />
            @if (invalid('company')) { <span class="field-error">Company is required.</span> }
          </div>
          <div class="field">
            <label for="f-location">City *</label>
            <input id="f-location" formControlName="location" list="f-cities" autocomplete="off" />
            <datalist id="f-cities">@for (c of cities; track c) { <option [value]="c"></option> }</datalist>
            @if (invalid('location')) { <span class="field-error">City is required.</span> }
          </div>
          <div class="field">
            <label for="f-source">Source *</label>
            <select id="f-source" formControlName="source">
              @for (s of sources; track s) { <option [value]="s">{{ s }}</option> }
            </select>
          </div>
          <div class="field wide">
            <label for="f-url">Application link <span class="hint">(https, optional)</span></label>
            <input id="f-url" type="url" formControlName="applicationUrl" placeholder="https://…" />
            @if (invalid('applicationUrl')) { <span class="field-error">Use a full https:// link, or leave blank.</span> }
          </div>
          <div class="field">
            <label for="f-status">Status *</label>
            <select id="f-status" formControlName="status">
              @for (s of statuses; track s) { <option [value]="s">{{ s }}</option> }
            </select>
            <span class="hint">Saved = interest only. Anything else counts as submitted.</span>
          </div>
          <div class="field">
            <label for="f-stage">Stage</label>
            <select id="f-stage" formControlName="stage">
              <option [ngValue]="null">No stage yet</option>
              @for (s of stages; track s) { <option [value]="s">{{ s }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="f-applied">Applied on</label>
            <input id="f-applied" type="datetime-local" formControlName="appliedAt" />
            <span class="hint">Filled automatically when you move out of Saved.</span>
          </div>
          <div class="field">
            <label for="f-interview">Interview date/time</label>
            <input id="f-interview" type="datetime-local" formControlName="interviewAt" />
          </div>
          <div class="field">
            <label for="f-follow">Follow-up date/time</label>
            <input id="f-follow" type="datetime-local" formControlName="followUpAt" />
          </div>
          <div class="field">
            <label for="f-rname">Recruiter name</label>
            <input id="f-rname" formControlName="recruiterName" autocomplete="off" />
          </div>
          <div class="field">
            <label for="f-rcontact">Recruiter contact</label>
            <input id="f-rcontact" formControlName="recruiterContact" autocomplete="off" />
          </div>
          <div class="field wide">
            <label for="f-desc">Description / notes</label>
            <textarea id="f-desc" formControlName="description"></textarea>
          </div>
        </div>
        @if (dateError()) { <p class="field-error" role="alert">{{ dateError() }}</p> }

        <div class="modal-actions">
          <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
          <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save' }}</button>
        </div>
      </form>
    </app-modal>
  `,
})
export class ApplicationFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(ApplicationService);
  private readonly notify = inject(NotifyService);

  /** Existing record to edit, or null to add a new one. */
  readonly app = input<Application | null>(null);
  /** All of the user's tracked records, used for duplicate checks. */
  readonly existing = input<Application[]>([]);
  readonly saved = output<Application>();
  readonly cancelled = output<void>();

  readonly cities = MAHARASHTRA_CITIES;
  readonly sources = JOB_SOURCES;
  readonly statuses = APPLICATION_STATUSES;
  readonly stages = APPLICATION_STAGES;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    company: ['', [Validators.required, Validators.maxLength(200)]],
    location: ['', [Validators.required, Validators.maxLength(120)]],
    source: ['Other' as (typeof JOB_SOURCES)[number], Validators.required],
    applicationUrl: ['', Validators.pattern(/^$|^https:\/\/\S+$/)],
    status: ['Saved' as ApplicationStatus, Validators.required],
    stage: [null as ApplicationStage | null],
    appliedAt: [''],
    interviewAt: [''],
    followUpAt: [''],
    recruiterName: ['', Validators.maxLength(120)],
    recruiterContact: ['', Validators.maxLength(200)],
    description: ['', Validators.maxLength(5000)],
  });

  ngOnInit(): void {
    this.populate();
  }

  private populate(): void {
    const a = this.app();
    if (!a) return;
    this.form.patchValue({
      title: a.title,
      company: a.company,
      location: a.location,
      source: a.source,
      applicationUrl: a.applicationUrl ?? '',
      status: a.status,
      stage: a.stage,
      appliedAt: toLocalInput(a.appliedAt),
      interviewAt: toLocalInput(a.interviewAt),
      followUpAt: toLocalInput(a.followUpAt),
      recruiterName: a.recruiterName ?? '',
      recruiterContact: a.recruiterContact ?? '',
      description: a.description,
    });
  }

  invalid(name: 'title' | 'company' | 'location' | 'applicationUrl'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.dirty || c.touched);
  }

  duplicate(): Application | undefined {
    const url = this.form.controls.applicationUrl.value;
    return url ? findDuplicate(this.existing(), { applicationUrl: url }, this.app()?.id) : undefined;
  }

  dateError(): string | null {
    const v = this.form.getRawValue();
    const applied = fromLocalInput(v.appliedAt);
    const interview = fromLocalInput(v.interviewAt);
    if (applied && interview && new Date(interview) < new Date(applied)) {
      return 'The interview is before the application date. Check both dates.';
    }
    return null;
  }

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    this.error.set(null);
    if (this.form.invalid || this.dateError() || this.duplicate()) return;

    const v = this.form.getRawValue();
    const input: ApplicationInput = {
      title: v.title,
      company: v.company,
      location: v.location,
      source: v.source,
      applicationUrl: v.applicationUrl || null,
      description: v.description,
      status: v.status,
      stage: v.status === 'Saved' ? null : v.stage,
      appliedAt: v.status === 'Saved' ? null : fromLocalInput(v.appliedAt),
      recruiterName: v.recruiterName || null,
      recruiterContact: v.recruiterContact || null,
      interviewAt: fromLocalInput(v.interviewAt),
      followUpAt: fromLocalInput(v.followUpAt),
      jobId: this.app()?.jobId ?? null,
    };

    this.busy.set(true);
    try {
      const existing = this.app();
      const result = existing
        ? await this.service.update(existing.id, input)
        : await this.service.create(input);
      this.notify.success(existing ? 'Application updated.' : 'Application added.');
      this.saved.emit(result);
    } catch (e) {
      this.error.set(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
}
