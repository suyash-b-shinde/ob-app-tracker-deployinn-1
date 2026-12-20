import { AfterViewInit, Component, ElementRef, Injectable, computed, inject, input, output, signal, viewChild } from '@angular/core';
import type { ApplicationStage, ApplicationStatus } from '../core/models';

// ---------- Notifications (toasts) ----------
export interface Toast {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

@Injectable({ providedIn: 'root' })
export class NotifyService {
  private nextId = 1;
  private readonly items = signal<Toast[]>([]);
  readonly toasts = this.items.asReadonly();

  success(message: string): void {
    this.push('success', message);
  }

  error(message: string): void {
    this.push('error', message);
  }

  dismiss(id: number): void {
    this.items.update((list) => list.filter((t) => t.id !== id));
  }

  private push(kind: Toast['kind'], message: string): void {
    const id = this.nextId++;
    this.items.update((list) => [...list, { id, kind, message }]);
    setTimeout(() => this.dismiss(id), kind === 'error' ? 7000 : 4000);
  }
}

@Component({
  selector: 'app-toasts',
  template: `
    <div class="toasts" aria-live="polite" role="status">
      @for (t of notify.toasts(); track t.id) {
        <div class="toast" [class.success]="t.kind === 'success'" [class.error]="t.kind === 'error'">
          <span>{{ t.message }}</span>
          <button type="button" class="btn btn-ghost btn-sm" (click)="notify.dismiss(t.id)" aria-label="Dismiss message">×</button>
        </div>
      }
    </div>
  `,
})
export class ToastsComponent {
  readonly notify = inject(NotifyService);
}

// ---------- Status badge (always shows text, colour is secondary) ----------
export function statusClass(status: ApplicationStatus): string {
  return 'badge-' + status.replace(/\s+/g, '');
}

@Component({
  selector: 'app-status-badge',
  template: `<span class="badge" [class]="'badge ' + cls()">{{ status() }}</span>`,
})
export class StatusBadgeComponent {
  readonly status = input.required<ApplicationStatus>();
  readonly cls = computed(() => statusClass(this.status()));
}

@Component({
  selector: 'app-stage-badge',
  template: `@if (stage()) { <span class="badge badge-stage">{{ stage() }}</span> }`,
})
export class StageBadgeComponent {
  readonly stage = input<ApplicationStage | null>(null);
}

// ---------- Modal (accessible dialog with Escape to close and focus on open) ----------
@Component({
  selector: 'app-modal',
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    <div class="overlay" [class.drawer-overlay]="variant() === 'drawer'" (click)="backdrop($event)">
      <div
        class="modal"
        [class.drawer]="variant() === 'drawer'"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        #panel
      >
        <div class="page-head" style="margin-bottom:0.75rem">
          <h2 [id]="titleId" style="margin:0">{{ title() }}</h2>
          <button type="button" class="btn btn-ghost btn-sm" (click)="close()" aria-label="Close dialog">Close</button>
        </div>
        <ng-content />
      </div>
    </div>
  `,
})
export class ModalComponent implements AfterViewInit {
  readonly title = input.required<string>();
  readonly variant = input<'dialog' | 'drawer'>('dialog');
  readonly closed = output<void>();
  readonly titleId = 'modal-' + Math.random().toString(36).slice(2, 8);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  ngAfterViewInit(): void {
    // Move focus into the dialog once, on open.
    const el = this.panel()?.nativeElement;
    setTimeout(() => el?.querySelector<HTMLElement>('input, select, textarea, button')?.focus(), 0);
  }

  close(): void {
    this.closed.emit();
  }

  onEscape(): void {
    this.closed.emit();
  }

  backdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closed.emit();
  }
}

// ---------- Confirm dialog for destructive actions ----------
@Component({
  selector: 'app-confirm',
  imports: [ModalComponent],
  template: `
    <app-modal [title]="title()" (closed)="cancelled.emit()">
      <p>{{ message() }}</p>
      <div class="modal-actions">
        <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
        <button type="button" class="btn" [class.btn-danger]="danger()" [class.btn-primary]="!danger()" (click)="confirmed.emit()">
          {{ confirmLabel() }}
        </button>
      </div>
    </app-modal>
  `,
})
export class ConfirmComponent {
  readonly title = input('Are you sure?');
  readonly message = input.required<string>();
  readonly confirmLabel = input('Confirm');
  readonly danger = input(true);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
