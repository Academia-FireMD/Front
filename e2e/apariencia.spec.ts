import { expect, test } from '@playwright/test';
import { loginAsAdminMock } from './helpers/auth.helper';
import { setupAppShellStubs } from './helpers/interceptors.helper';
import perfil from './fixtures/user-alumno.json';

test.use({ colorScheme: 'light', serviceWorkers: 'block' });

test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === new URL(baseURL!).origin
      ? route.continue()
      : route.fulfill({json: []});
  });
});

const report = process.env['APPEARANCE_REPORT_DIR'] || 'test-results';

test('apariencia persistente, sistema y teclado con marca simulada', async ({
  page,
}) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost') &&
      url.port === (process.env['E2E_PORT'] || '4201')
    )
      return route.continue();
    return route.fulfill({ json: [] });
  });
  await loginAsAdminMock(page);
  await page.route('**/api/app-config', (route) =>
    route.fulfill({
      json: {
        appName: 'Academia QA',
        logoUrl: null,
        primaryColor: '#f5dc14',
        secondaryColor: '#234567',
        updatedAt: '2026-01-01',
      },
    }),
  );
  let guardada: 'light' | 'dark' | 'system' | null = null;
  await page.route('**/user/profile', (route) =>
    route.fulfill({ json: { ...perfil, aparienciaCampus: guardada } }),
  );
  await page.route('**/user/profile/apariencia', (route) => {
    expect(route.request().method()).toBe('PUT');
    guardada = route.request().postDataJSON().aparienciaCampus;
    return route.fulfill({ json: { aparienciaCampus: guardada } });
  });
  await page.goto('/app/profile');
  const selector = page.getByRole('group', { name: 'Apariencia del campus' });
  const claro = selector.getByRole('radio', { name: 'Claro' });
  const oscuro = selector.getByRole('radio', { name: 'Oscuro' });
  const sistema = selector.getByRole('radio', { name: 'Sistema' });
  await expect(sistema).toBeChecked();
  await expect(
    page.getByRole('button', { name: 'Activar modo oscuro' }),
  ).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'light',
  );
  const menu = page.locator('.lateral-bar .p-menu');
  await expect(menu).toHaveCSS('background-color', 'rgb(245, 220, 20)');
  await expect(menu.locator('.p-menuitem-link').first()).toHaveCSS(
    'color',
    'rgb(0, 0, 0)',
  );
  await page.screenshot({ path: `${report}/claro.png` });

  await oscuro.focus();
  await expect(oscuro).toBeFocused();
  await oscuro.press('Space');
  await expect.poll(() => guardada).toBe('dark');
  await expect(oscuro).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
  await expect(menu).toHaveCSS('background-color', 'rgb(32, 43, 59)');
  await page.screenshot({ path: `${report}/oscuro.png` });

  await page.reload();
  await expect(oscuro).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
  await page.screenshot({ path: `${report}/recarga-oscuro.png` });

  await claro.click();
  await expect.poll(() => guardada).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'light',
  );
  await sistema.click();
  await expect.poll(() => guardada).toBe('system');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'light',
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
  await page.screenshot({ path: `${report}/sistema-oscuro.png` });
  const colors = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(
      [
        '--primary-color',
        '--primary-color-text',
        '--surface-card',
        '--text-color',
      ].map((k) => [k, style.getPropertyValue(k).trim()]),
    );
  });
  const luminance = (hex: string) => {
    const rgb = hex
      .match(/[\da-f]{2}/gi)!
      .map((x) => parseInt(x, 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const contrast = (a: string, b: string) => {
    const x = luminance(a),
      y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const measured = {
    action: contrast(colors['--primary-color'], colors['--primary-color-text']),
    text: contrast(colors['--surface-card'], colors['--text-color']),
  };
  expect(measured.action).toBeGreaterThanOrEqual(4.5);
  expect(measured.text).toBeGreaterThanOrEqual(4.5);
  console.log(
    'Contraste medido:',
    JSON.stringify(measured),
    JSON.stringify(colors),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sistema).toBeVisible();
  expect((await sistema.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(
    page.getByRole('button', { name: 'Activar modo claro' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Abrir menú del campus' }),
  ).toHaveCSS('color', 'rgb(0, 0, 0)');
  await page.screenshot({ path: `${report}/movil-oscuro.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/preguntas**', (route) =>
    route.request().isNavigationRequest()
      ? route.continue()
      : route.fulfill({
          json: { data: [], pagination: { skip: 0, take: 10, count: 0 } },
        }),
  );
  await page.goto('/app/test/preguntas');
  await expect(page.getByPlaceholder('Buscar preguntas')).toBeVisible();
  await page.getByRole('button', { name: 'Ficheros' }).click();
  await expect(page.getByText('Gestión de ficheros')).toBeVisible();
  await page
    .locator('.p-dialog')
    .evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .forEach((animation) => animation.finish()),
    );
  await page.screenshot({ path: `${report}/preguntas-dialogo-oscuro.png` });
});

test('el hover del menú resalta la fila y conserva el foco, la ruta y el grupo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await loginAsAdminMock(page, { ...perfil, rol: 'ADMIN' });
  await page.route('**/api/app-config', (route) =>
    route.fulfill({
      json: { primaryColor: '#bb292a', secondaryColor: '#2c2c2c' },
    }),
  );
  await page.goto('/app/profile');
  const sidebar = page.locator('.lateral-bar');
  const menu = sidebar.locator('.p-menu');
  const group = menu.locator('.menu-header').filter({ hasText: 'Gestión' });
  const users = menu.locator('a[href="/app/test/user"]');
  const selected = menu.locator('a[aria-current="page"]');
  const radio = page.getByRole('radio', { name: 'Sistema' });

  await radio.focus();
  await expect(sidebar).toHaveCSS('width', '70px');
  await sidebar.hover({ position: { x: 18, y: 28 } });
  await expect(sidebar).toHaveCSS('width', '250px');
  await expect(group).toBeVisible();
  await expect(menu.locator('.p-submenu-header').first()).not.toHaveCSS(
    'background-color',
    await menu.evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator('html')).toHaveAttribute(
      'data-campus-theme',
      scheme,
    );
    await users.hover();
    await expect(users).toHaveCSS('cursor', 'pointer');
    await expect(users).toHaveCSS(
      'background-color',
      scheme === 'light' ? 'rgba(255, 255, 255, 0.1)' : 'rgb(54, 64, 79)',
    );
    await expect(
      users.locator('xpath=ancestor::li[1]').locator('.p-menuitem-content'),
    ).toHaveCSS('box-shadow', 'none');
    await expect(radio).toBeFocused();
    await expect(selected).toHaveAttribute('href', '/app/profile');
    await expect(page).toHaveURL(/\/app\/profile$/);
  }
  await group.click();
  await expect(users).toHaveCount(0);
  await group.click();
  await expect(users).toBeVisible();
  await page.emulateMedia({ colorScheme: 'light' });
  const modulos = menu.locator('a[href="/app/test/modulos"]');
  await modulos.click();
  await expect(modulos).toHaveAttribute('aria-current', 'page');
  const label = modulos.getByText('Modulos', { exact: true });
  const icon = modulos.locator('.pi-book');
  await users.hover();
  await expect(modulos).toHaveCSS('background-color', 'rgb(207, 105, 106)');
  for (const part of [icon, label]) {
    await expect(part).toHaveCSS('color', 'rgb(255, 255, 255)');
  }
  await modulos.hover();
  await expect(modulos).toHaveCSS(
    'background-color',
    'rgba(255, 255, 255, 0.1)',
  );
  await expect(
    menu
      .getByRole('menuitem', { name: 'Modulos', exact: true })
      .locator('.p-menuitem-content'),
  ).toHaveCSS('background-color', 'rgb(233, 236, 239)');
  for (const part of [icon, label]) {
    await expect(part).toHaveCSS('color', 'rgb(150, 33, 34)');
  }
  await group.hover();
  const lista = menu.getByRole('menu');
  await lista.press('Home');
  await expect(users.locator('xpath=ancestor::li[1]')).toHaveClass(/p-focus/);
  await lista.press('ArrowDown');
  await expect(modulos.locator('xpath=ancestor::li[1]')).toHaveClass(/p-focus/);
  await expect(modulos).toHaveAttribute('aria-current', 'page');
  await expect(modulos).toHaveCSS('background-color', 'rgb(207, 105, 106)');
  await expect(modulos).toHaveCSS('outline-style', 'solid');
  await page.mouse.move(700, 40);
  await expect(sidebar).toHaveCSS('width', '70px');
});

test('separa auth y dos perfiles en un navegador compartido, y recupera un guardado sin red', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.port === (process.env['E2E_PORT'] || '4201')
      ? route.continue()
      : route.fulfill({ json: [] });
  });
  await setupAppShellStubs(page);

  const cuentas = [
    { ...perfil, id: 101, email: 'alumno-a@example.test', nombre: 'Cuenta A' },
    { ...perfil, id: 202, email: 'alumno-b@example.test', nombre: 'Cuenta B' },
  ];
  const guardadas = new Map<number, string>();
  let fallo = true;
  let guardados = 0;
  const jwt = (cuenta: (typeof cuentas)[number]) =>
    `x.${Buffer.from(
      JSON.stringify({
        sub: cuenta.id,
        email: cuenta.email,
        rol: 'ALUMNO',
        exp: 9999999999,
      }),
    ).toString('base64url')}.x`;
  const cuentaDe = (authorization: string | undefined) =>
    cuentas.find((cuenta) => authorization === `Bearer ${jwt(cuenta)}`)!;

  await page.route('**/auth/login', (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    const cuenta = cuentas.find(
      ({ email }) => email === route.request().postDataJSON().email,
    )!;
    return route.fulfill({
      json: { access_token: jwt(cuenta), refresh_token: jwt(cuenta) },
    });
  });
  await page.route('**/user/get-by-email', (route) =>
    route.fulfill({ json: cuentaDe(route.request().headers().authorization) }),
  );
  await page.route('**/user/profile', (route) => {
    const cuenta = cuentaDe(route.request().headers().authorization);
    return route.fulfill({
      json: { ...cuenta, aparienciaCampus: guardadas.get(cuenta.id) ?? null },
    });
  });
  await page.route('**/user/profile/apariencia', (route) => {
    const cuenta = cuentaDe(route.request().headers().authorization);
    const { aparienciaCampus } = route.request().postDataJSON();
    expect(cuenta.id).toBe(101);
    expect(aparienciaCampus).toBe('dark');
    guardados++;
    if (fallo) return route.abort('internetdisconnected');
    guardadas.set(cuenta.id, aparienciaCampus);
    return route.fulfill({ json: { aparienciaCampus } });
  });

  async function login(cuenta: (typeof cuentas)[number]) {
    await page.locator('input[formControlName="email"]').fill(cuenta.email);
    await page.locator('app-password-input input').fill('prueba123');
    await page.locator('app-async-button button').first().click();
    await expect(page).toHaveURL(/\/app\//);
  }

  async function salir() {
    await page.getByRole('menuitem', { name: 'Desconectarse' }).click();
    await expect(page).toHaveURL(/\/auth\/login$/);
  }

  const root = page.locator('html');
  await page.goto('/auth/login');
  await page.getByRole('button', { name: 'Activar modo oscuro' }).click();
  await expect(root).toHaveAttribute('data-campus-theme', 'dark');
  await page.goto('/auth/recuperar-contrasenya');
  await expect(
    page.getByRole('button', { name: 'Activar modo claro' }),
  ).toBeVisible();
  await page.route('**/examenes/simulacro/1', (route) =>
    route.fulfill({ json: null }),
  );
  await page.goto('/simulacros/realizar-simulacro/1');
  await expect(
    page.getByRole('button', { name: 'Activar modo claro' }),
  ).toBeVisible();
  await page.goto('/auth/login');

  await login(cuentas[0]);
  await page.goto('/app/profile');
  await expect(root).toHaveAttribute('data-campus-theme', 'light');
  await page.getByRole('radio', { name: 'Oscuro' }).click();
  await expect(root).toHaveAttribute('data-campus-theme', 'dark');
  const retry = page.getByRole('button', {
    name: 'Reintentar guardar la apariencia',
  });
  await expect(retry).toBeVisible();
  fallo = false;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect.poll(() => guardadas.get(101)).toBe('dark');
  expect(guardados).toBe(2);

  await salir();
  await expect(root).toHaveAttribute('data-campus-theme', 'dark');
  await login(cuentas[1]);
  await expect(root).toHaveAttribute('data-campus-theme', 'light');
  await page.goto('/app/profile');
  await expect(page.getByRole('radio', { name: 'Sistema' })).toBeChecked();
  await salir();
  await login(cuentas[0]);
  await expect(root).toHaveAttribute('data-campus-theme', 'dark');
  await page.reload();
  await expect(root).toHaveAttribute('data-campus-theme', 'dark');
});
