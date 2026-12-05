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
    await expect(frame.locator('.bar #sync')).toBeHidden();
    const volver = page.getByTestId('estudio-volver');
    await expect.poll(async () => {
      const boton = await volver.boundingBox();
      const lector = await page.getByTestId('estudio-iframe').boundingBox();
      if (!boton || !lector) return false;
      return boton.x >= lector.x && boton.y >= lector.y && await volver.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
    }).toBe(true);
    if (width === 390) {
      const acciones = await Promise.all(['sim', 'reto', 'prog'].map(async act => frame.locator(`.bar [data-act="${act}"]`).boundingBox()));
      expect(acciones.every(rect => rect && rect.height >= 44 && Math.abs(rect.y - acciones[0]!.y) < 1 && rect.x + rect.width <= width)).toBe(true);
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
    await expect(page.locator('app-appearance-toggle')).toHaveCount(0);
    expect(await frame.locator('html').evaluate(el => getComputedStyle(el).getPropertyValue('--f-display'))).toContain('Barlow Condensed');
    const lector = await page.getByTestId('estudio-iframe').boundingBox();
    expect(Math.abs(lector!.x + lector!.width - width)).toBeLessThanOrEqual(1);
    if (width >= 820) {
      const franja = await page.locator('.lateral-bar').boundingBox();
      expect(Math.abs(lector!.x - (franja!.x + franja!.width))).toBeLessThanOrEqual(1);
      expect(Math.abs(lector!.y)).toBeLessThanOrEqual(1);
    }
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

test('la hoja sigue visible al abrir de nuevo el lector y desplegar el menú', async ({ context }) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.setViewportSize({width: 1440, height: 900});
  const ruta = `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`;
  const frame = visor(page);
  const selector = frame.locator('#hojaSel');
  const comprobarHoja = async () => {
    await expect(selector).toHaveValue('2');
    await expect.poll(() => frame.locator('.sheet[data-h="2"]').evaluate(el => {
      const area = document.querySelector('#pText')!.getBoundingClientRect();
      const hoja = el.getBoundingClientRect();
      return hoja.bottom > area.top + 60 && hoja.top < area.bottom;
    })).toBe(true);
  };
  await page.goto(ruta);
  await expect(selector.locator('option')).toHaveCount(19);
  const inicial = backend.cuenta(1).partes.get('pos')?.j;
  await selector.selectOption('2');
  await comprobarHoja();
  await expect.poll(() => {
    const pos = backend.cuenta(1).partes.get('pos')?.j;
    return !!pos && pos !== inicial && !!JSON.parse(pos).hoja;
  }).toBe(true);
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    await page.goto(ruta);
    await expect(page.getByTestId('estudio-workspace')).toHaveAttribute('data-estado','saved');
    const lateral = page.locator('.lateral-bar');
    await lateral.hover({position:{x:16,y:70}});
    await expect.poll(async () => Math.round((await lateral.boundingBox())!.width)).toBe(250);
    await comprobarHoja();
    await selector.hover();
    await expect.poll(async () => Math.round((await lateral.boundingBox())!.width)).toBe(70);
    await comprobarHoja();
  }
});
