import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { campusReturnUrl } from '../shared/utils/campus-return-url';

export function hasCampusSession(auth: AuthService): boolean {
  const claims = auth.decodeToken();
  if (!claims?.rol || claims.rol === 'SIN_APROBACION') return false;
  const expired =
    typeof claims.exp === 'number' && claims.exp <= Date.now() / 1000;
  return !expired || !!auth.getRefreshToken();
}

export const campusSessionGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  if (hasCampusSession(auth)) return true;
  if (auth.getToken() || auth.getRefreshToken()) auth.clearToken();
  return inject(Router).createUrlTree(['/auth/login'], {
    queryParams: { returnUrl: campusReturnUrl(state.url) },
  });
};
