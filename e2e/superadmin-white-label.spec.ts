import { expect, Page, test } from '@playwright/test';
import type { AppConfig } from '../src/app/shared/models/app-config.model';
import userAlumnoFixture from './fixtures/user-alumno.json';

/**
 * E2E smoke white-label MVP (§8.2).
 *
 * Cubre los 7 escenarios de §8.2 mockeando los endpoints `/api/app-config`
 * y `/api/app-config/modulos` con interceptors Playwright. NO requiere
 * backend real corriendo — solo el dev server Angular.
 */

interface MockEstadoModulos {
  PLANIFICACION: boolean;
  SIMULACROS: boolean;
  HORARIOS: boolean;
  DOCUMENTACION: boolean;
  CURSOS: boolean;
  EXAMEN: boolean;
  TEST: boolean;
  FLASHCARDS: boolean;
  FACTURACION: boolean;
}

test.use({ colorScheme: 'light' });

const defaultConfig: AppConfig = {
  appName: 'TecnikaFire',
  logoUrl: null,
  primaryColor: '#FF6B35',
  secondaryColor: '#004E89',
  updatedAt: '2026-05-21T10:00:00Z',
};

const defaultModulos: MockEstadoModulos = {
  PLANIFICACION: true,
  SIMULACROS: true,
  HORARIOS: true,
  DOCUMENTACION: true,
  CURSOS: true,
  EXAMEN: true,
  TEST: true,
  FLASHCARDS: true,
  FACTURACION: true,
};

async function setupAppConfigMocks(
  page: Page,
  state: { config: AppConfig; modulos: MockEstadoModulos },
): Promise<void> {
  await page.route('**/api/app-config', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(state.config),
      });
    }
    if (req.method() === 'PUT') {
      const body = req.postDataJSON() as Partial<AppConfig> & {
        updatedAt: string;
      };
      if (body.updatedAt !== state.config.updatedAt) {
        return route.fulfill({ status: 409, json: { code: 'STALE_CONFIG' } });
      }
      state.config = {
        ...state.config,
        ...body,
        updatedAt: new Date().toISOString(),
      };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(state.config),
      });
    }
    return route.continue();
  });

  await page.route('**/api/app-config/modulos', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(state.modulos),
    }),
  );

  await page.route('**/api/app-config/modulos/*', (route) => {
    const url = route.request().url();
    const m = url.split('/').pop() as keyof MockEstadoModulos;
    const body = route.request().postDataJSON() as { habilitado: boolean };
    if (m && m in state.modulos) {
      state.modulos[m] = body.habilitado;
    }
    return route.fulfill({ status: 200, body: '{}' });
  });

  await page.route('**/api/app-config/logo', (route) => {
    if (route.request().method() === 'DELETE') {
      state.config = {
        ...state.config,
        logoUrl: null,
        updatedAt: new Date().toISOString(),
      };
      return route.fulfill({ json: state.config });
    }
    state.config = {
      ...state.config,
      logoUrl: 'https://cdn/uploaded-logo.png',
      updatedAt: new Date().toISOString(),
    };
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(state.config),
    });
  });
}

async function loginAs(
  page: Page,
  rol: 'ALUMNO' | 'ADMIN' | 'SUPERADMIN',
): Promise<void> {
  const email = `${rol.toLowerCase()}@t.com`;
  const payload = Buffer.from(
    JSON.stringify({ rol, email, sub: 1, exp: 9_999_999_999 }),
  ).toString('base64');
  const mockJwt = `x.${payload}.x`;
  const userFixture = { ...userAlumnoFixture, rol };

  // Scope SOLO a POST: no interceptar la navegación GET a /auth/login (pintaría
  // el JSON). NO mockeamos /api/app-config aquí: lo posee setupAppConfigMocks
  // (stateful, es lo que este test verifica).
  await page.route('**/auth/login', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: mockJwt,
            refresh_token: mockJwt,
          }),
        })
      : route.continue(),
  );
  await page.route('**/user/get-by-email', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(userFixture),
    }),
  );
  await page.route('**/user/profile', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(userFixture),
    }),
  );
  await page.route('**/api/config', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ verifactuEnabled: false }),
    }),
  );
  await page.route('**/ai-assistant/token', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ reason: 'DISABLED' }),
    }),
  );

  await page.goto('/auth/login');
  await page.locator('input[formControlName="email"]').fill(email);
  await page.locator('app-password-input input').fill('test1234');
  await page.locator('app-async-button button').first().click();
  await page.waitForURL('**/app/**', { timeout: 15_000 });
}

test.describe('White-label superadmin panel', () => {
  // El mock se recrea en beforeEach pero vive en el scope del fichero; no es
  // seguro ejecutar estos tests en paralelo con fullyParallel habilitado.
  test.describe.configure({ mode: 'serial' });

  let state: { config: AppConfig; modulos: MockEstadoModulos };

  test.beforeEach(async ({ page, context }) => {
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.port === (process.env['E2E_PORT'] || '4201')
        ? route.continue()
        : route.abort('blockedbyclient');
    });
    state = {
      config: { ...defaultConfig },
      modulos: { ...defaultModulos },
    };
    await setupAppConfigMocks(page, state);
  });

  test('SUPERADMIN ve entrada Configuración en menú', async ({ page }) => {
    await loginAs(page, 'SUPERADMIN');
    // El menú lateral renderiza las hojas (no el label del grupo 'Configuración')
    // y está COLAPSADO a iconos: el texto del label está oculto hasta el hover,
    // pero el nombre accesible del menuitem ('White-label') existe siempre.
    await expect(
      page.getByRole('menuitem', { name: 'White-label' }),
    ).toBeVisible({ timeout: 10_000 });
  });

  test('panel /superadmin/config renderiza 3 secciones', async ({ page }) => {
    await loginAs(page, 'SUPERADMIN');
    await page.goto('/app/superadmin/config');
    await expect(
      page.locator('[data-testid="section-branding"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="section-logo"]')).toBeVisible();
    await expect(page.locator('[data-testid="section-modulos"]')).toBeVisible();
  });

  test('cambia primaryColor → CSS var --primary-color actualizada', async ({
    page,
  }) => {
    await loginAs(page, 'SUPERADMIN');
    await page.goto('/app/superadmin/config');
    await page.locator('[data-testid="input-primaryColor"]').fill('#FF0000');
    await page.locator('[data-testid="btn-save-branding"]').click();
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue(
              '--primary-color',
            ),
          ),
        { timeout: 5_000 },
      )
      .toContain('#FF0000');
  });

  test('previsualiza y guarda la paleta oscura, hereda y recupera conflicto 409', async ({
    page,
  }) => {
    await page.route('**/user/profile/apariencia', (route) =>
      route.fulfill({ json: route.request().postDataJSON() }),
    );
    await loginAs(page, 'SUPERADMIN');
    await page.goto('/app/superadmin/config');
    const light = page.getByRole('tab', { name: 'Claro' });
    const dark = page.getByRole('tab', { name: 'Oscuro' });
    await light.focus();
    await light.press('ArrowRight');
    await expect(dark).toBeFocused();
    await expect(dark).toHaveAttribute('aria-selected', 'true');

    const primary = page.getByTestId('input-darkPrimaryColor');
    const secondary = page.getByTestId('input-darkSecondaryColor');
    await primary.fill('#ffffff');
    await secondary.fill('#000000');
    await page.getByTestId('input-darkBackgroundColor').fill('#fefefe');
    await page.getByTestId('input-darkSurfaceColor').fill('#111111');
    const preview = page.getByRole('region', { name: 'Vista previa · Oscuro' });
    await expect(preview).toHaveCSS('background-color', 'rgb(254, 254, 254)');
    await expect(preview.getByRole('button', { name: 'Secundario' })).toHaveCSS(
      'color',
      'rgb(255, 255, 255)',
    );
    await expect(page.locator('html')).toHaveAttribute(
      'data-campus-theme',
      'light',
    );
    await page.getByTestId('btn-save-branding').click();
    await expect.poll(() => state.config.darkSurfaceColor).toBe('#111111');

    await page.goto('/app/profile');
    await page.getByRole('radio', { name: 'Oscuro' }).click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-campus-theme',
      'dark',
    );
    await page.goto('/app/superadmin/config');
    await dark.click();
    await expect(page.locator('html')).toHaveCSS('--surface-card', '#111111');
    await expect(page.locator('html')).toHaveCSS('--primary-color', '#ffffff');
    await secondary.fill('');
    await page.getByTestId('btn-save-branding').click();
    await expect.poll(() => state.config.darkSecondaryColor).toBeNull();
    await expect(page.locator('html')).toHaveCSS(
      '--secondary-color',
      defaultConfig.secondaryColor,
    );

    state.config = {
      ...state.config,
      darkPrimaryColor: '#aa2244',
      updatedAt: '2026-09-11T00:00:00Z',
    };
    await primary.fill('#abcdef');
    await page.getByTestId('btn-save-branding').click();
    await expect(primary).toHaveValue('#aa2244');
    await expect(page.locator('html')).toHaveCSS('--primary-color', '#aa2244');
  });

  test('toggle SIMULACROS OFF → al recargar el menú no muestra Simulacros', async ({
    page,
  }) => {
    await loginAs(page, 'SUPERADMIN');
    await page.goto('/app/superadmin/config');
    await page.locator('[data-testid="switch-modulo-SIMULACROS"]').click();
    // ahora hacemos un nuevo "login" como ALUMNO para forzar reload con modulos OFF
    await loginAs(page, 'ALUMNO');
    await expect(page.getByText('Simulacros')).toHaveCount(0);
  });

  test('delete logo → fallback aplicado en sidebar', async ({ page }) => {
    state.config.logoUrl = 'https://cdn/old-logo.png';
    await loginAs(page, 'SUPERADMIN');
    await page.goto('/app/superadmin/config');
    await page.locator('[data-testid="btn-delete-logo"]').click();
    await page.getByRole('button', { name: 'Sí, eliminar' }).click();
    // logo del sidenav debería ser el fallback /white_logo.png
    await expect
      .poll(() =>
        page.locator('.image-container img').first().getAttribute('src'),
      )
      .toContain('white_logo.png');
  });

  test('ALUMNO no ve entrada Configuración en menú', async ({ page }) => {
    await loginAs(page, 'ALUMNO');
    // La entrada real del superadmin ('White-label') no debe existir para alumno.
    await expect(
      page.getByRole('menuitem', { name: 'White-label' }),
    ).toHaveCount(0);
    await expect(page.getByText('Configuración')).toHaveCount(0);
  });

  test('ALUMNO accediendo a /app/superadmin/config es redirigido', async ({
    page,
  }) => {
    await loginAs(page, 'ALUMNO');
    await page.goto('/app/superadmin/config');
    await expect(page).toHaveURL(/\/acceso-denegado$/);
    await expect(
      page.getByRole('heading', { name: 'No tienes acceso a esta sección' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Ir a mi perfil' }).click();
    await expect(page).toHaveURL(/\/app\/profile$/);
  });
});
