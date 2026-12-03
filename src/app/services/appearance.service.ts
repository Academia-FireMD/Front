import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
import {
  AppearancePreference,
  CampusTheme,
  isAppearancePreference,
} from '../shared/models/appearance.model';
import { profileAppearanceSaved } from '../store/user/user.actions';
import { AppConfigService } from './app-config.service';
import {
  AuthSessionService,
  AuthSessionSnapshot,
} from './auth-session.service';
import { UserService } from './user.service';

export const APPEARANCE_KEY = 'campus-appearance';
const ACCOUNT_KEY_PREFIX = `${APPEARANCE_KEY}:user:`;

interface AccountPreference {
  preference: AppearancePreference;
  pending: boolean;
}

@Injectable({ providedIn: 'root' })
export class AppearanceService {
  private readonly sessions = inject(AuthSessionService);
  private readonly users = inject(UserService);
  private readonly config = inject(AppConfigService);
  private readonly store = inject(Store);
  private readonly destroy = inject(DestroyRef);
  private readonly media = window.matchMedia?.('(prefers-color-scheme: dark)');

  private readonly currentPreference = signal<AppearancePreference>('system');
  private readonly currentTheme = signal<CampusTheme>('light');
  private readonly currentSync = signal<'idle' | 'saving' | 'pending'>('idle');
  private readonly impersonation = signal(false);
  readonly preference = this.currentPreference.asReadonly();
  readonly theme = this.currentTheme.asReadonly();
  readonly sync = this.currentSync.asReadonly();
  readonly isImpersonating = this.impersonation.asReadonly();

  private readonly memory = new Map<string, AccountPreference>();
  private readonly writing = new Set<string>();
  private anonymousPreference = this.readAnonymous();
  private appliedTheme: CampusTheme | undefined;
  /** Una lectura iniciada antes de un clic nunca reemplaza esa elección. */
  private revision = 0;

  constructor() {
    this.sessions.changes$
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((session) => this.activate(session));

    const onThemeChange = () => this.apply();
    const onOnline = () => this.retry();
    this.media?.addEventListener?.('change', onThemeChange);
    window.addEventListener('online', onOnline);
    this.destroy.onDestroy(() => {
      this.media?.removeEventListener?.('change', onThemeChange);
      window.removeEventListener('online', onOnline);
    });
  }

  toggle(): void {
    this.setPreference(this.theme() === 'dark' ? 'light' : 'dark');
  }

  setPreference(value: AppearancePreference): void {
    const session = this.sessions.snapshot();
    const key = this.accountKey(session);
    this.revision++;
    this.currentPreference.set(value);
    this.apply();

    if (!session.authenticated) {
      this.anonymousPreference = value;
      this.writeStorage(APPEARANCE_KEY, value);
    } else if (key && !session.isImpersonating) {
      this.cache(key, { preference: value, pending: true });
      this.currentSync.set('saving');
      void this.save(session, key);
    }
  }

  retry(): void {
    const session = this.sessions.snapshot();
    const key = this.accountKey(session);
    if (!key || session.isImpersonating || this.sync() !== 'pending') return;
    this.currentSync.set('saving');
    void this.save(session, key);
  }

  /** Devuelve un reconciliador ligado a la generación y al momento del GET. */
  reconcileProfile(session: AuthSessionSnapshot) {
    const revision = this.revision;
    return (remote: AppearancePreference | null | undefined) => {
      const key = this.accountKey(session);
      // undefined permite convivir con una API anterior durante el despliegue.
      if (remote === undefined || !key || !this.sessions.isCurrent(session))
        return remote;

      const local = this.readAccount(key);
      if (
        revision !== this.revision ||
        (!session.isImpersonating && local?.pending)
      ) {
        return this.preference();
      }

      const preference = isAppearancePreference(remote) ? remote : 'system';
      if (!session.isImpersonating) {
        this.cache(key, { preference, pending: false });
      }
      this.currentPreference.set(preference);
      this.apply();
      return remote;
    };
  }

  private activate(session: AuthSessionSnapshot): void {
    this.revision++;
    const key = this.accountKey(session);
    const cached = key ? this.readAccount(key) : undefined;
    this.impersonation.set(session.isImpersonating);
    this.currentPreference.set(
      session.authenticated
        ? (cached?.preference ?? 'system')
        : this.anonymousPreference,
    );
    this.currentSync.set(
      cached?.pending && !session.isImpersonating ? 'pending' : 'idle',
    );
    this.apply();
  }

  private async save(session: AuthSessionSnapshot, key: string): Promise<void> {
    if (this.writing.has(key) || !this.sessions.isCurrent(session)) return;
    this.writing.add(key);
    const revision = this.revision;
    const value = this.preference();

    try {
      const { aparienciaCampus } = await firstValueFrom(
        this.users.updateAppearance$(value),
      );
      if (!isAppearancePreference(aparienciaCampus)) {
        throw new Error('Respuesta de apariencia inválida');
      }
      if (this.sessions.isCurrent(session) && this.revision === revision) {
        this.revision++;
        this.currentPreference.set(aparienciaCampus);
        this.cache(key, { preference: aparienciaCampus, pending: false });
        this.currentSync.set('idle');
        this.apply();
        this.store.dispatch(profileAppearanceSaved({ aparienciaCampus }));
      }
    } catch {
      if (this.sessions.isCurrent(session) && this.revision === revision) {
        this.currentSync.set('pending');
      }
    } finally {
      this.writing.delete(key);
      const current = this.sessions.snapshot();
      // Un nuevo clic puede esperar al PUT previo de su cuenta. Al cambiar
      // de cuenta, solo se puede continuar con el token de la sesión activa.
      if (this.sync() === 'saving' && this.accountKey(current) === key) {
        void this.save(current, key);
      }
    }
  }

  private apply(): void {
    const preference = this.preference();
    const theme =
      preference === 'system'
        ? this.media?.matches
          ? 'dark'
          : 'light'
        : preference;
    const root = document.documentElement;
    this.currentTheme.set(theme);
    if (this.appliedTheme === theme && root.dataset['campusTheme'] === theme)
      return;
    this.appliedTheme = theme;
    root.dataset['campusTheme'] = theme;
    this.config.applyCssVars(theme);
  }

  private accountKey(session: AuthSessionSnapshot): string | null {
    if (typeof session.sub !== 'string' && typeof session.sub !== 'number')
      return null;
    return `${ACCOUNT_KEY_PREFIX}${session.sub}`;
  }

  private readAnonymous(): AppearancePreference {
    try {
      const value = localStorage.getItem(APPEARANCE_KEY);
      return isAppearancePreference(value) ? value : 'system';
    } catch {
      return 'system';
    }
  }

  private readAccount(key: string): AccountPreference | undefined {
    const active = this.memory.get(key);
    if (active) return active;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const { preference, pending } = JSON.parse(raw);
        if (isAppearancePreference(preference)) {
          return { preference, pending: pending === true };
        }
      }
    } catch {
      /* El navegador puede impedir acceder al almacenamiento. */
    }
    return undefined;
  }

  private cache(key: string, value: AccountPreference): void {
    this.memory.set(key, value);
    this.writeStorage(key, JSON.stringify(value));
  }

  private writeStorage(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* La elección sigue aplicada aunque el navegador bloquee la caché. */
    }
  }
}
