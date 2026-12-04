import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const superadminGuard: CanActivateFn = () => {
  const role = inject(AuthService).decodeToken()?.rol;
  if (role === 'SUPERADMIN') return true;
  return inject(Router).parseUrl(
    role && role !== 'SIN_APROBACION' ? '/acceso-denegado' : '/auth/login',
  );
};
