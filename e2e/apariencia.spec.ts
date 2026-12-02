import { expect, test } from '@playwright/test';
import { loginAsAdminMock } from './helpers/auth.helper';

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
  await page.reload();
  const select = page.getByLabel('Apariencia');
  await expect(select).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'light',
  );
  await page.screenshot({ path: `${report}/claro.png` });
  await select.focus();
  await expect(select).toBeFocused();
  await select.press('ArrowDown');
  await select.press('Enter');
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
  await select.press('Escape');
  await page.screenshot({ path: `${report}/oscuro.png` });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
  await page.screenshot({ path: `${report}/recarga-oscuro.png` });
  await page.getByLabel('Apariencia').selectOption('system');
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
  await page.locator('.bar button').click();
  await expect(page.getByLabel('Apariencia')).toBeVisible();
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
