import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { superadminGuard } from './superadmin.guard';

describe('superadminGuard', () => {
  function check(rol: string | null) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { decodeToken: () => (rol ? { rol } : null) },
        },
      ],
    });
    const result = TestBed.runInInjectionContext(() =>
      superadminGuard({} as any, {} as any),
    );
    return result instanceof UrlTree
      ? TestBed.inject(Router).serializeUrl(result)
      : result;
  }

  it('permite SUPERADMIN', () => expect(check('SUPERADMIN')).toBe(true));
  it.each(['ADMIN', 'ALUMNO'])(
    'explica el permiso insuficiente a %s',
    (rol) => {
      expect(check(rol)).toBe('/acceso-denegado');
    },
  );
  it.each([null, 'SIN_APROBACION'])(
    'lleva al login sin sesión admitida (%s)',
    (rol) => {
      expect(check(rol)).toBe('/auth/login');
    },
  );
});
