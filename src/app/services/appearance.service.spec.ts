import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { environment } from '../../environments/environment';
import { profileAppearanceSaved } from '../store/user/user.actions';
import { AppearanceService, APPEARANCE_KEY } from './appearance.service';
import { AuthSessionService } from './auth-session.service';
import { UserService } from './user.service';

const PROFILE_URL = `${environment.apiUrl}/user/profile`;
const PUT_URL = `${PROFILE_URL}/apariencia`;
const accountKey = (id: number) => `${APPEARANCE_KEY}:user:${id}`;

describe('AppearanceService', () => {
  let service: AppearanceService;
  let sessions: AuthSessionService;
  let http: HttpTestingController;
  let users: UserService;
  let listener: () => void;
  let dark: boolean;
  const dispatch = jest.fn();

  beforeEach(() => {
    localStorage.clear();
    dark = false;
    dispatch.mockReset();
    window.matchMedia = jest.fn(
      () =>
        ({
          get matches() {
            return dark;
          },
          addEventListener(_type: string, handler: () => void) {
            listener = handler;
          },
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    );

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Store, useValue: { dispatch } },
      ],
    });
    service = TestBed.inject(AppearanceService);
    sessions = TestBed.inject(AuthSessionService);
    http = TestBed.inject(HttpTestingController);
    users = TestBed.inject(UserService);
  });

  afterEach(() => {
    http.verify();
    document.documentElement.removeAttribute('style');
    document.documentElement.removeAttribute('data-campus-theme');
    jest.restoreAllMocks();
  });

  function login(sub: number, isImpersonating = false) {
    return sessions.start({ sub, isImpersonating });
  }

  it('sigue el SO de inicio, notifica a los lectores y persiste la elección anónima', () => {
    const event = jest.fn();
    window.addEventListener('campus-appearance-change', event);
    expect(service.preference()).toBe('system');
    dark = true;
    listener();
    expect(document.documentElement.dataset['campusTheme']).toBe('dark');
    service.toggle();
    expect(localStorage.getItem(APPEARANCE_KEY)).toBe('light');
    expect(document.documentElement.dataset['campusTheme']).toBe('light');
    expect(event).toHaveBeenCalledTimes(2);
    window.removeEventListener('campus-appearance-change', event);
  });

  it('carga null desde el perfil como Sistema y no aplica la preferencia anónima a la cuenta', () => {
    service.setPreference('dark');
    login(1);
    expect(service.preference()).toBe('system');
    localStorage.setItem(
      accountKey(2),
      JSON.stringify({ preference: 'dark', pending: false }),
    );
    login(2);
    expect(service.theme()).toBe('dark');
    users.getUserProfile$().subscribe();
    http.expectOne(PROFILE_URL).flush({ id: 2, aparienciaCampus: null });
    expect(service.preference()).toBe('system');
    expect(service.theme()).toBe('light');
    sessions.invalidate();
    expect(service.theme()).toBe('dark');
    expect(localStorage.getItem(APPEARANCE_KEY)).toBe('dark');
  });

  it('ignora un perfil de la cuenta anterior aunque se comparta la petición en vuelo', () => {
    login(1);
    users.getUserProfile$().subscribe();
    users.getUserProfile$().subscribe();
    const anterior = http.expectOne(PROFILE_URL);
    login(2);
    users.getUserProfile$().subscribe();
    http.expectOne(PROFILE_URL).flush({ id: 2, aparienciaCampus: 'light' });
    anterior.flush({ id: 1, aparienciaCampus: 'dark' });
    expect(service.preference()).toBe('light');
    expect(JSON.parse(localStorage.getItem(accountKey(2))!).preference).toBe(
      'light',
    );
    expect(localStorage.getItem(accountKey(1))).toBeNull();
  });

  it('serializa clics rápidos y descarta un GET anterior al PUT confirmado', async () => {
    login(1);
    service.setPreference('dark');
    const first = http.expectOne(PUT_URL);
    expect(first.request.method).toBe('PUT');
    expect(first.request.body).toEqual({ aparienciaCampus: 'dark' });
    service.setPreference('light');
    http.expectNone(PUT_URL);
    first.flush({ aparienciaCampus: 'dark' });
    await Promise.resolve();
    const last = http.expectOne(PUT_URL);
    expect(last.request.body).toEqual({ aparienciaCampus: 'light' });

    users.getUserProfile$().subscribe();
    const oldProfile = http.expectOne(PROFILE_URL);
    last.flush({ aparienciaCampus: 'light' });
    await Promise.resolve();
    oldProfile.flush({ id: 1, aparienciaCampus: 'dark' });
    expect(service.preference()).toBe('light');
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      profileAppearanceSaved({ aparienciaCampus: 'light' }),
    );
  });

  it('aplica localmente un fallo de red y reintenta con la misma cuenta', async () => {
    login(1);
    service.setPreference('dark');
    http.expectOne(PUT_URL).error(new ProgressEvent('error'));
    await Promise.resolve();
    expect(service.theme()).toBe('dark');
    expect(service.sync()).toBe('pending');
    expect(JSON.parse(localStorage.getItem(accountKey(1))!).pending).toBe(true);
    service.retry();
    http.expectOne(PUT_URL).flush({ aparienciaCampus: 'dark' });
    await Promise.resolve();
    expect(service.sync()).toBe('idle');
    expect(JSON.parse(localStorage.getItem(accountKey(1))!).pending).toBe(
      false,
    );
  });

  it('no envía clics pendientes de A con el token de B ni escribe en impersonación', async () => {
    login(1);
    service.setPreference('dark');
    const first = http.expectOne(PUT_URL);
    service.setPreference('light');
    login(2);
    expect(service.preference()).toBe('system');
    first.flush({ aparienciaCampus: 'dark' });
    await Promise.resolve();
    http.expectNone(PUT_URL);
    expect(dispatch).not.toHaveBeenCalled();
    expect(localStorage.getItem(accountKey(2))).toBeNull();

    login(1, true);
    service.setPreference('system');
    expect(service.preference()).toBe('system');
    http.expectNone(PUT_URL);
    expect(JSON.parse(localStorage.getItem(accountKey(1))!)).toEqual({
      preference: 'light',
      pending: true,
    });
  });

  it('la preferencia anónima funciona aunque esté bloqueado el almacenamiento', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('blocked');
    });
    service.setPreference('dark');
    login(1);
    sessions.invalidate();
    expect(service.theme()).toBe('dark');
  });

  it('un GET no reemplaza la elección local si la caché existente es de solo lectura', async () => {
    localStorage.setItem(
      accountKey(1),
      JSON.stringify({ preference: 'light', pending: false }),
    );
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('blocked');
    });
    login(1);
    service.setPreference('dark');
    const write = http.expectOne(PUT_URL);
    users.getUserProfile$().subscribe();
    http.expectOne(PROFILE_URL).flush({ id: 1, aparienciaCampus: 'light' });
    expect(service.preference()).toBe('dark');
    write.flush({ aparienciaCampus: 'dark' });
    await Promise.resolve();
    expect(service.sync()).toBe('idle');
  });

  it('mantiene el título de la página al cambiar de apariencia', () => {
    document.title = 'Temario';
    service.setPreference('dark');
    expect(document.title).toBe('Temario');
  });
});
