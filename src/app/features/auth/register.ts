import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

const passwordsMatch = (g: AbstractControl): ValidationErrors | null =>
  g.get('password')?.value === g.get('confirm')?.value ? null : { mismatch: true };

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="auth-wrap">
      <div class="card auth-card">
        <h1>Create account</h1>

        @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }
        @if (confirmationSent()) {
          <div class="banner banner-info" role="status">
            Account created. Check your email to confirm your address, then <a routerLink="/login">sign in</a>.
          </div>
        }

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field section-gap">
            <label for="name">Full name</label>
            <input id="name" formControlName="name" autocomplete="name" />
          </div>
          <div class="field section-gap">
            <label for="email">Email</label>
            <input id="email" type="email" formControlName="email" autocomplete="email" />
            @if (form.controls.email.invalid && form.controls.email.touched) { <span class="field-error">Enter a valid email address.</span> }
          </div>
          <div class="field section-gap">
            <label for="password">Password <span class="hint">(at least 8 characters)</span></label>
            <input id="password" type="password" formControlName="password" autocomplete="new-password" />
            @if (form.controls.password.invalid && form.controls.password.touched) { <span class="field-error">Use at least 8 characters.</span> }
          </div>
          <div class="field section-gap">
            <label for="confirm">Confirm password</label>
            <input id="confirm" type="password" formControlName="confirm" autocomplete="new-password" />
            @if (form.hasError('mismatch') && form.controls.confirm.touched) { <span class="field-error">Passwords do not match.</span> }
          </div>
          <div class="section-gap">
            <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Creating…' : 'Create account' }}</button>
          </div>
        </form>

        <div class="auth-links"><a routerLink="/login">Already have an account? Sign in</a></div>
      </div>
    </div>
  `,
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmationSent = signal(false);

  readonly form = this.fb.nonNullable.group(
    {
      name: ['', [Validators.required, Validators.maxLength(120)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirm: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    try {
      const { needsConfirmation } = await this.auth.signUp(v.name, v.email, v.password);
      if (needsConfirmation) {
        this.confirmationSent.set(true);
      } else {
        await this.router.navigateByUrl('/dashboard');
      }
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
