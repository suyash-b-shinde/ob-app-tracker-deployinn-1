import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="auth-wrap">
      <div class="card auth-card">
        <h1>Sign in</h1>
        <p class="muted small">Track your AI engineering applications in one place.</p>

        @if (error()) { <div class="banner banner-error" role="alert">{{ error() }}</div> }

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field section-gap">
            <label for="email">Email</label>
            <input id="email" type="email" formControlName="email" autocomplete="email" />
            @if (showError('email')) { <span class="field-error">Enter a valid email address.</span> }
          </div>
          <div class="field section-gap">
            <label for="password">Password</label>
            <input id="password" type="password" formControlName="password" autocomplete="current-password" />
            @if (showError('password')) { <span class="field-error">Password is required.</span> }
          </div>
          <div class="section-gap">
            <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
          </div>
        </form>

        <div class="auth-links">
          <a routerLink="/register">Create an account</a>
          <a routerLink="/forgot-password">Forgot password?</a>
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  showError(name: 'email' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.dirty || c.touched);
  }

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.signIn(this.form.getRawValue().email, this.form.getRawValue().password);
      await this.router.navigateByUrl('/dashboard');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
