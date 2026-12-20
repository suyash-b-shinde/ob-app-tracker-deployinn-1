import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Blocks the app until a publishable key is configured. */
export const configuredGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();
  return auth.configured ? true : router.createUrlTree(['/setup']);
};

/** Protects authenticated routes. Waits for session restoration first. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();
  if (!auth.configured) return router.createUrlTree(['/setup']);
  return auth.user() ? true : router.createUrlTree(['/login']);
};

/** Keeps signed-in users away from the sign-in and registration pages. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();
  if (!auth.configured) return router.createUrlTree(['/setup']);
  return auth.user() ? router.createUrlTree(['/dashboard']) : true;
};
