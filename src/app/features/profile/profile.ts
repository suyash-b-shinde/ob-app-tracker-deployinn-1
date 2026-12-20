import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ProfileService } from '../../core/data/services';
import { friendlyError } from '../../core/data/errors';
import { MAHARASHTRA_CITIES } from '../../core/logic/tracker-logic';
import { NotifyService } from '../../shared/ui';
import type { UserProfile } from '../../core/models';

export const splitList = (value: string): string[] =>
  [...new Set(value.split(',').map((s) => s.trim()).filter(Boolean))];

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule],
  template: `
    <div class="page-head">
      <div>
        <h1>Profile</h1>
        <p class="muted">Your preferences help you filter jobs. Stored in your private account.</p>
      </div>
    </div>

    @if (loadError()) {
      <div class="banner banner-error" role="alert">{{ loadError() }}</div>
    }

    @if (!profile()) {
      <div class="card empty">{{ loadError() ? '' : 'Loading profile…' }}</div>
    } @else {
      <form class="card" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="name">Name</label>
            <input id="name" formControlName="name" autocomplete="name" />
          </div>
          <div class="field">
            <label for="email">Email <span class="hint">(from your sign-in account)</span></label>
            <input id="email" [value]="profile()!.email" disabled />
          </div>
          <div class="field">
            <label for="linkedin">LinkedIn profile URL</label>
            <input id="linkedin" type="url" formControlName="linkedinUrl" placeholder="https://www.linkedin.com/in/…" />
            <span class="hint">Information only. Does not grant access to your LinkedIn account.</span>
            @if (form.controls.linkedinUrl.invalid && form.controls.linkedinUrl.dirty) { <span class="field-error">Must start with https://</span> }
          </div>
          <div class="field">
            <label for="naukri">Naukri profile URL</label>
            <input id="naukri" type="url" formControlName="naukriUrl" placeholder="https://www.naukri.com/…" />
            <span class="hint">Information only. Does not grant access to your Naukri account.</span>
            @if (form.controls.naukriUrl.invalid && form.controls.naukriUrl.dirty) { <span class="field-error">Must start with https://</span> }
          </div>
          <div class="field wide">
            <label for="locations">Preferred cities <span class="hint">(comma separated)</span></label>
            <input id="locations" formControlName="preferredLocations" list="maharashtra-cities" placeholder="Pune, Mumbai, Thane" />
            <datalist id="maharashtra-cities">
              @for (c of cities; track c) { <option [value]="c"></option> }
            </datalist>
          </div>
          <div class="field wide">
            <label for="roles">Target job titles <span class="hint">(comma separated)</span></label>
            <input id="roles" formControlName="targetRoles" placeholder="AI Engineer, GenAI Engineer, LLM Engineer" />
          </div>
          <div class="field wide">
            <label for="skills">Skills <span class="hint">(comma separated)</span></label>
            <input id="skills" formControlName="skills" placeholder="Python, PyTorch, LLM, RAG" />
          </div>
          <div class="field">
            <label for="exp">Experience (years)</label>
            <input id="exp" type="number" min="0" max="60" step="0.5" formControlName="experienceYears" />
            @if (form.controls.experienceYears.invalid && form.controls.experienceYears.dirty) { <span class="field-error">Enter 0 to 60.</span> }
          </div>
          <div class="field">
            <label for="salary">Expected salary (annual, INR)</label>
            <input id="salary" type="number" min="0" step="1000" formControlName="expectedSalary" />
          </div>
          <div class="field">
            <label for="notice">Notice period</label>
            <input id="notice" formControlName="noticePeriod" placeholder="e.g. 30 days" />
          </div>
          <div class="field">
            <label for="resume">Resume name <span class="hint">(metadata only in V1; the file is not uploaded)</span></label>
            <input id="resume" formControlName="resumeName" placeholder="e.g. Asha-AI-Resume-2026.pdf" />
          </div>
        </div>

        <div class="btn-row section-gap">
          <button type="submit" class="btn btn-primary" [disabled]="busy() || form.invalid">{{ busy() ? 'Saving…' : 'Save profile' }}</button>
          <span class="muted small" role="status">{{ savedNote() }}</span>
        </div>
      </form>
    }
  `,
})
export class ProfileComponent {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(ProfileService);
  private readonly notify = inject(NotifyService);

  readonly cities = MAHARASHTRA_CITIES;
  readonly profile = signal<UserProfile | null>(null);
  readonly busy = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly savedNote = signal('');

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.maxLength(120)],
    linkedinUrl: ['', Validators.pattern(/^$|^https:\/\/\S+$/)],
    naukriUrl: ['', Validators.pattern(/^$|^https:\/\/\S+$/)],
    preferredLocations: [''],
    targetRoles: [''],
    skills: [''],
    experienceYears: [null as number | null, [Validators.min(0), Validators.max(60)]],
    expectedSalary: [null as number | null, Validators.min(0)],
    noticePeriod: ['', Validators.maxLength(60)],
    resumeName: ['', Validators.maxLength(200)],
  });

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    try {
      const p = await this.service.getOrCreate();
      this.profile.set(p);
      this.form.reset({
        name: p.name,
        linkedinUrl: p.linkedinUrl ?? '',
        naukriUrl: p.naukriUrl ?? '',
        preferredLocations: p.preferredLocations.join(', '),
        targetRoles: p.targetRoles.join(', '),
        skills: p.skills.join(', '),
        experienceYears: p.experienceYears,
        expectedSalary: p.expectedSalary,
        noticePeriod: p.noticePeriod ?? '',
        resumeName: p.resumeName ?? '',
      });
    } catch (e) {
      this.loadError.set(friendlyError(e));
    }
  }

  async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.savedNote.set('');
    try {
      const updated = await this.service.update({
        name: v.name,
        linkedinUrl: v.linkedinUrl || null,
        naukriUrl: v.naukriUrl || null,
        preferredLocations: splitList(v.preferredLocations),
        targetRoles: splitList(v.targetRoles),
        skills: splitList(v.skills),
        experienceYears: v.experienceYears,
        expectedSalary: v.expectedSalary,
        noticePeriod: v.noticePeriod || null,
        resumeName: v.resumeName || null,
      });
      this.profile.set(updated);
      this.notify.success('Profile saved.');
      this.savedNote.set('Saved to your account.');
    } catch (e) {
      this.notify.error(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
}
