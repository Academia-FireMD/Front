import { expect, test } from '@playwright/test';
import { servidorEstudio, visor } from './estudio.fixture';
import perfil from '../e2e/fixtures/user-alumno.json';

test('Sistema cambia la apariencia del librillo abierto y conserva la hoja y la nota', async ({
  context,
}) => {
  test.skip(
    process.env['ESTUDIO_QA_VARIANTE'] === 'staging',
    'En staging la vista única enseña el PDF; la edición R07 sigue fuera de staging.',
  );
  const backend = servidorEstudio();
  const page = await backend.preparar(context);
  let preferida = 'system';
  await page.route('**/user/profile', (route) =>
    route.fulfill({
      json: { ...perfil, id: 1, rol: 'ALUMNO', aparienciaCampus: preferida },
    }),
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/app/profile');
  await expect(page.getByRole('radio', { name: 'Sistema' })).toBeChecked();
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );

  const frame = visor(page);
  const hoja = frame.locator('#hojaSel');
  await hoja.selectOption('1');
  const tab = frame.getByRole('button', { name: /Tarjetas y notas/ });
  if (await tab.isVisible()) await tab.click();
  const panel = frame.locator('[data-act="acc"][data-k="n"]');
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const teclado = frame.locator('[data-act="nmode"][data-v="tecla"]');
  if ((await teclado.getAttribute('aria-pressed')) !== 'true')
    await teclado.click();
  await frame.locator('[data-act="tnadd"]').click();
  const nota = frame.locator('#ab-n textarea').last();
  await nota.fill('Nota de prueba en la segunda hoja');

  const colorFondo = () =>
    frame
      .locator('html')
      .evaluate((raiz) =>
        getComputedStyle(raiz).getPropertyValue('--campus-fondo').trim(),
      );
  const fondoClaro = await colorFondo();
  expect(fondoClaro).not.toBe('');
  const documento = await nota.elementHandle();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
  await expect.poll(colorFondo).not.toBe(fondoClaro);
  await expect(hoja).toHaveValue('1');
  await expect(nota).toHaveValue('Nota de prueba en la segunda hoja');
  expect(await documento!.evaluate((elemento) => elemento.isConnected)).toBe(
    true,
  );

  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(colorFondo).toBe(fondoClaro);
  await expect(hoja).toHaveValue('1');

  await page.route('**/user/profile/apariencia', (route) => {
    preferida = route.request().postDataJSON().aparienciaCampus;
    return route.fulfill({ json: { aparienciaCampus: preferida } });
  });
  const cambio = page.waitForRequest(
    (request) =>
      request.url().endsWith('/user/profile/apariencia') &&
      request.method() === 'PUT',
  );
  await page.goto('/app/profile');
  await page.getByRole('radio', { name: 'Oscuro' }).click();
  expect((await cambio).postDataJSON()).toEqual({ aparienciaCampus: 'dark' });
  await expect(page.getByRole('radio', { name: 'Oscuro' })).toBeChecked();
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  await expect(frame.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
});
