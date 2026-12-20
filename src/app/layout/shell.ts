import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { NotifyService } from '../shared/ui';
import { friendlyError } from '../core/data/errors';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <div class="topbar">
        <strong>OB APP Tracker</strong>
        <button type="button" class="btn btn-sm" (click)="menuOpen.set(!menuOpen())" [attr.aria-expanded]="menuOpen()" aria-controls="sidebar-nav">
          {{ menuOpen() ? 'Close menu' : 'Menu' }}
        </button>
      </div>

      <nav id="sidebar-nav" class="sidebar" [class.open]="menuOpen()" aria-label="Main">
        <div class="brand">OB APP Tracker</div>
        @for (item of nav; track item.path) {
          <a class="nav-link" [routerLink]="item.path" routerLinkActive="active" (click)="menuOpen.set(false)">{{ item.label }}</a>
        }
        <div class="sidebar-foot">
          <p class="small muted" style="word-break:break-all">{{ auth.user()?.email }}</p>
          <button type="button" class="btn btn-sm" (click)="signOut()">Sign out</button>
        </div>
      </nav>

      <main class="main" id="main">
        <router-outlet />
      </main>
    </div>
  `,
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  readonly menuOpen = signal(false);

  readonly nav = [
    { path: '/dashboard', label: 'Dashboard' },
    { path: '/jobs', label: 'Jobs' },
    { path: '/tracker', label: 'Application Tracker' },
    { path: '/profile', label: 'Profile' },
  ];

  async signOut(): Promise<void> {
    try {
      await this.auth.signOut();
    } catch (e) {
      this.notify.error(friendlyError(e));
    }
  }
}
