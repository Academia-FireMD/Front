import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { servidorEstudio, visor } from './estudio.fixture';

test.use({ hasTouch: true });

test('capturas privadas del lector R12 en la primera hoja', async ({
  context,
}) => {
  const carpeta =
    process.env['ESTUDIO_QA_CAPTURAS'] ?? test.info().outputPath('capturas');
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  const frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(frame.locator('#hojaSel')).toHaveValue('0');
  for (const [width, height] of [
    [820, 1180],
    [1180, 820],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    if (width === 390) {
      await expect(
        page.getByRole('button', { name: 'Abrir menú del campus' }),
      ).toBeVisible();
      await expect
        .poll(async () => {
          const menu = await page
            .getByRole('button', { name: 'Abrir menú del campus' })
            .boundingBox();
          const header = await page.getByTestId('estudio-iframe').boundingBox();
          return !!menu && !!header && header.y >= menu.y + menu.height - 1;
        })
        .toBe(true);
    }
    await expect(frame.locator('#hojaSel')).toHaveValue('0');
    await expect(frame.locator('#pText .sheet.cur')).toBeVisible();
    await expect(page.locator('.visor-header')).toHaveCount(0);
    await expect(frame.locator('.bar .doc')).toBeVisible();
    await expect(frame.locator('.bar .logo, #thmBtn')).toHaveCount(0);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await frame
      .locator('body')
      .evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    await frame
      .locator('#pText')
      .evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
    await expect
      .poll(() => frame.locator('#pText').evaluate((el) => el.scrollTop))
      .toBe(0);
    if (width === 1180) {
      await expect(frame.locator('#pTest')).toBeVisible();
      await expect(frame.locator('#pCards')).toBeVisible();
    }
    await page.screenshot({
      path: join(carpeta, `estatutos-integrado-${width}x${height}.png`),
    });
  }
  await frame.locator('#hojaSel').selectOption('1');
  await frame.locator('body').evaluate(() => {
    (window as any).__qa_instancia = 'misma';
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('.lateral-bar').hover();
  await page.mouse.move(1100, 40);
  await expect(frame.locator('#hojaSel')).toHaveValue('1');
  expect(
    await frame.locator('body').evaluate(() => (window as any).__qa_instancia),
  ).toBe('misma');
});
