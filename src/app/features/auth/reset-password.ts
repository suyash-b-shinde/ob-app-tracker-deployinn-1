import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../shared/ui';

const match = (g: AbstractControl): ValidationErrors | null =>
  g.get('password')?.value === g.get('confirm')?.value ? null : { mismatch: true };

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="auth-wrap">
      <div class="card auth-card">
        <h1>Choose a new password</h1>
        @if (!auth.user()) {
          <div class="banner banner-warn" role="status">
            This page works from the link in your reset email. Open that link to continue, or <a routerLink="/forgot-password">request a new one</a>.
          </div>
        } @else {
          @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field section-gap">
              <label for="password">New password <span class="hint">(at least 8 characters)</span></label>
              <input id="password" type="password" formControlName="password" autocomplete="new-password" />
            </div>
            <div class="field section-gap">
              <label for="confirm">Confirm new password</label>
              <input id="confirm" type="password" formControlName="confirm" autocomplete="new-password" />
              @if (form.hasError('mismatch') && form.controls.confirm.touched) { <span class="field-error">Passwords do not match.</span> }
            </div>
            <div class="section-gap">
              <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save new password' }}</button>
            </div>
          </form>
        }
      </div>
    </div>
  `,
})
export class ResetPasswordComponent {
  readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group(
    {
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirm: ['', Validators.required],
    },
    { validators: match },
  );

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.setNewPassword(this.form.getRawValue().password);
      this.notify.success('Password updated.');
      await this.router.navigateByUrl('/dashboard');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
