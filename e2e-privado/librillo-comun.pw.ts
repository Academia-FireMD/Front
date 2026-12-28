import { salidaCampus } from './librillo-salida.fixture';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { visor } from './estudio.fixture';
import { preparar } from './librillo-comun.fixture';

test('un PDF sin preparar usa el motor común sin transferir sesión al marco', async ({
  context,
}) => {
  const { page, id, tema, operaciones, descargas, partes } =
    await preparar(context);
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + id + '&vista=pdf',
  );
  const frame = visor(page);
  await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(frame.locator('.pdf-run').first()).toBeAttached();
  await expect(frame.getByText('Nota antigua sintética')).toBeAttached();
  expect(descargas).toContain('alumno:POST');
  expect(operaciones).toContain('/cuaderno');
  const datos = await frame
    .locator('.pdf-run')
    .first()
    .evaluate((el) => ({
      texto: el.textContent,
      ancho: parseFloat((el as HTMLElement).style.width),
    }));
  expect(datos.texto).toContain('Documento de prueba');
  expect(datos.ancho).toBeGreaterThan(1);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  await expect(
    page.getByText('El navegador no ha podido guardar el borrador.', {
      exact: false,
    }),
  ).toHaveCount(0);
  await expect(page.getByTestId('estudio-iframe')).toHaveAttribute(
    'sandbox',
    'allow-scripts allow-modals',
  );
  expect(
    await frame.locator('body').evaluate(() => {
      try {
        return !!parent.document;
      } catch {
        return false;
      }
    }),
  ).toBe(false);
  const carpeta =
    process.env['ESTUDIO_QA_CAPTURAS'] ?? test.info().outputPath('capturas');
  mkdirSync(carpeta, { recursive: true });
  for (const [width, height] of [
    [1180, 820],
    [820, 1180],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
      'src',
      /^blob:/,
    );
    await page.screenshot({
      path: join(carpeta, 'comun-pdf-' + width + '.png'),
    });
  }
  await page.setViewportSize({ width: 1180, height: 820 });
  await frame.locator('#thmBtn').click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await frame.locator('#campusExtra summary').click();
  await expect(
    frame.getByText('Banco del tema', { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: join(carpeta, 'comun-pdf-banco-oscuro-1180.png'),
  });
  await frame.locator('#campusExtra summary').press('Escape');
  await expect(frame.locator('#campusExtra')).not.toHaveAttribute('open', '');
  await frame.locator('#thmBtn').click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.setViewportSize({ width: 1440, height: 900 });
  await frame.locator('#pTest').getByText('Una', { exact: true }).click();
  await expect
    .poll(() => Object.values(partes).some((p) => p.j.includes('eval-prueba')))
    .toBe(true);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  await frame.locator('#hojaSel').selectOption('1');
  await expect(frame.locator('.pdf-raster').nth(1)).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await frame.locator('#campusExtra summary').click();
  await expect(
    frame.getByText('Banco del tema', { exact: true }),
  ).toBeVisible();
  await expect(
    frame.getByRole('button', { name: 'Edición interactiva' }),
  ).toHaveCount(0);
  await expect(salidaCampus(frame)).toBeVisible();
  await expect(salidaCampus(page)).toHaveCount(0);
  await expect(frame.locator('#homeBtn')).toHaveCount(0);
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + id + '&vista=librillo',
  );
  await expect(visor(page).locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await salidaCampus(frame).click();
  await expect(
    page.getByRole('heading', { name: 'Mis documentos' }),
  ).toBeVisible();
});

test('PDF escaneado sin texto y previa administrativa no usan perfil personal', async ({
  context,
}) => {
  const { page, id, tema, operaciones, descargas } = await preparar(context, {
    admin: true,
    escaneo: true,
  });
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + id + '&vista=pdf',
  );
  const frame = visor(page);
  await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(
    frame.getByText('PDF sin texto seleccionable.', { exact: false }).first(),
  ).toBeVisible();
  await expect(frame.locator('.pdf-run')).toHaveCount(0);
  expect(descargas).toEqual(['admin:GET']);
  expect(operaciones).toEqual(['metadata', '/app']);
  const carpeta =
    process.env['ESTUDIO_QA_CAPTURAS'] ?? test.info().outputPath('capturas');
  mkdirSync(carpeta, { recursive: true });
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.screenshot({
    path: join(carpeta, 'comun-pdf-escaneado-admin-820.png'),
  });
});

test('fallo de acceso V2 no ofrece visor clásico', async ({ context }) => {
  const { page, id, tema } = await preparar(context, { error: 403 });
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + id + '&vista=pdf',
  );
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Este contenido no está disponible' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Abrir visor PDF clásico' }),
  ).toHaveCount(0);
  await expect(salidaCampus(page)).toBeVisible();
  await expect(salidaCampus(page).locator('img')).toBeVisible();
  await salidaCampus(page).click();
  await expect(
    page.getByRole('heading', { name: 'Mis documentos' }),
  ).toBeVisible();
});

test('la ruta de estudio individual abre PDF autorizado sin edición catalogada', async ({
  context,
}) => {
  const { page, id, tema } = await preparar(context);
  await page.goto(
    '/app/documentacion/alumno/librillo/' + id + '?tema=' + tema.id,
  );
  const frame = visor(page);
  await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  await expect(salidaCampus(frame)).toBeVisible();
  await expect(salidaCampus(page)).toHaveCount(0);
  await expect
    .poll(
      async () => (await page.getByTestId('estudio-iframe').boundingBox())?.y,
    )
    .toBe(0);
  await expect(
    page.getByRole('button', {
      name: 'Consultar trabajo anterior en el servidor',
    }),
  ).toHaveCount(0);
  await expect(
    page.getByText('Hay trabajo personal de una versión o visor anterior.', {
      exact: false,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: 'Recuperar trabajo anterior',
      exact: true,
    }),
  ).toHaveCount(0);
});

test('un documento preparado abre su hoja también desde un enlace antiguo al PDF', async ({
  context,
}) => {
  const { page, id, tema, descargas } = await preparar(context, { r12: true });
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + id + '&vista=pdf-clasico',
  );
  await expect(visor(page).getByText('Texto R12 sintético 1')).toBeVisible();
  await expect(page.locator('app-previa-librillos-pdf')).toHaveCount(0);
  expect(descargas).toEqual([]);
});

test('motor V2 ausente pasa solo al visor clásico, sin confundir acceso', async ({
  context,
}) => {
  const { page, id, tema } = await preparar(context, { error: 404 });
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + id + '&vista=pdf',
  );
  await expect(page.locator('app-previa-librillos-pdf')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Abrir visor PDF clásico' }),
  ).toHaveCount(0);
  await expect(salidaCampus(page)).toBeVisible();
  await expect(salidaCampus(page).locator('img')).toBeVisible();
  await salidaCampus(page).click();
  await expect(
    page.getByRole('heading', { name: 'Mis documentos' }),
  ).toBeVisible();
});

test('el alumno abre un documento textual sin PDF, sin selector y con salida exclusiva por logo', async ({
  context,
}) => {
  const { page, id, tema } = await preparar(context, {
    r12: true,
    sinPdf: true,
  });
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + id + '&vista=pdf',
  );
  const frame = visor(page);
  await expect(frame.getByText('Texto R12 sintético 1')).toBeVisible();
  await expect(salidaCampus(frame)).toBeVisible();
  await expect(salidaCampus(page)).toHaveCount(0);
  await expect(frame.locator('#homeBtn')).toHaveCount(0);
  const carpeta =
    process.env['ESTUDIO_QA_CAPTURAS'] ?? test.info().outputPath('capturas');
  mkdirSync(carpeta, { recursive: true });
  for (const [width, height] of [
    [1180, 820],
    [820, 1180],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(salidaCampus(frame)).toBeVisible();
    await page.screenshot({
      path: join(carpeta, 'comun-texto-claro-' + width + '.png'),
    });
  }
  await frame.locator('#thmBtn').click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.screenshot({ path: join(carpeta, 'comun-texto-oscuro-820.png') });
  await salidaCampus(frame).press('Space');
  await expect(
    page.getByRole('heading', { name: 'Mis documentos' }),
  ).toBeVisible();
});
