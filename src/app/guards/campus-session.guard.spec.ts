import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
} from '@angular/router';
import { AuthService } from '../services/auth.service';
import { campusSessionGuard } from './campus-session.guard';
import { campusReturnUrl } from '../shared/utils/campus-return-url';

describe('acceso al campus y retorno al login', () => {
  const target = '/app/test/preguntas?tema=a%20b#seleccion';
  const auth = {
    decodeToken: jest.fn(),
    getToken: jest.fn(),
    getRefreshToken: jest.fn(),
    clearToken: jest.fn(),
  };
  const guard = () =>
    TestBed.runInInjectionContext(() =>
      campusSessionGuard(
        {} as ActivatedRouteSnapshot,
        { url: target } as RouterStateSnapshot,
      ),
    );
  beforeEach(() => {
    jest.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: auth }],
    });
  });

  it('conserva ruta, parámetros y fragmento al pedir autenticación', () => {
    const router = TestBed.inject(Router);
    expect(guard()).toEqual(
      router.createUrlTree(['/auth/login'], {
        queryParams: { returnUrl: target },
      }),
    );
    expect(auth.clearToken).not.toHaveBeenCalled();
  });

  it('permite renovar credenciales caducadas cuando hay refresh', () => {
    auth.decodeToken.mockReturnValue({ rol: 'ALUMNO', exp: 1 });
    auth.getRefreshToken.mockReturnValue('refresh');
    expect(guard()).toBe(true);
    expect(auth.clearToken).not.toHaveBeenCalled();
  });

  it.each([
    'https://otro.test/app',
    '//otro.test',
    '/app/../auth/login',
    '/app/%2e%2e/perfil',
    '/app/%5c%5cotro.test',
    '/auth/login',
    '/app-falsa',
  ])('rechaza el retorno fuera del campus %s', (url) => {
    expect(campusReturnUrl(url)).toBeNull();
  });
});
