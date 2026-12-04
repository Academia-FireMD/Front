import { expect, test } from '@playwright/test';
import { servidorEstudio, visor } from './estudio.fixture';

test('R12 abre desde el Temario y guarda una nota mediante el padre', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.goto('/app/librillos?vista=documentos');
  await page.getByRole('button', { name: /Normativa/ }).click();
  await page.getByRole('button', { name: /4 · Estatutos de prueba/ }).click();
  await page.getByRole('link', { name: 'Original · Estatutos' }).click();
  const frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  await frame.locator('#hojaSel').selectOption('1');
  const tab = frame.getByRole('button', { name: /Tarjetas y notas/ });
  if (await tab.isVisible()) await tab.click();
  const panel = frame.locator('[data-act="acc"][data-k="n"]');
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const teclado = frame.locator('[data-act="nmode"][data-v="tecla"]');
  if ((await teclado.getAttribute('aria-pressed')) !== 'true')
    await teclado.click();
  await frame.locator('[data-act="tnadd"]').click();
  await frame.locator('#ab-n textarea').last().fill('Nota R12 de prueba');
  await frame.locator('#ab-n textarea').last().blur();
  await expect
    .poll(() =>
      [...backend.cuenta(1).partes.entries()].some(
        ([k, v]) => k.startsWith('notas') && v.j.includes('Nota R12 de prueba'),
      ),
    )
    .toBe(true);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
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

  backend.opciones.offline = true;
  await frame.locator('#ab-n textarea').last().fill('Cambio pendiente sin red');
  await frame.locator('#ab-n textarea').last().blur();
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'offline',
    { timeout: 15000 },
  );
  await page.reload();
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(frame.locator('#ab-n textarea').last()).toHaveValue(
    'Cambio pendiente sin red',
  );
  backend.opciones.offline = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect
    .poll(
      () =>
        [...backend.cuenta(1).partes.values()].some((v) =>
          v.j.includes('Cambio pendiente sin red'),
        ),
      { timeout: 15000 },
    )
    .toBe(true);
  backend.opciones.contenidoObsoleto = true;
  await frame
    .locator('#ab-n textarea')
    .last()
    .fill('Cambio pendiente tras revisión');
  await frame.locator('#ab-n textarea').last().blur();
  await expect(page.getByTestId('estudio-estado')).toContainText(
    'contenido ha cambiado',
    { timeout: 15000 },
  );
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
  expect(
    [...backend.cuenta(1).partes.values()].some((v) =>
      v.j.includes('Cambio pendiente tras revisión'),
    ),
  ).toBe(false);
  backend.opciones.contenidoObsoleto = false;
  backend.opciones.contenidoRevision = 'revision-nueva';
  const anteriores = backend.peticiones.filter((p) =>
    p.endpoint.endsWith('/indice'),
  ).length;
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('contenido ha cambiado');
  await expect(page.getByTestId('estudio-iframe')).toHaveCount(0);
  const borradores = await page.evaluate(
    () =>
      new Promise<unknown[]>((resolve, reject) => {
        const abrir = indexedDB.open('tf-estudio');
        abrir.onerror = () => reject(abrir.error);
        abrir.onsuccess = () => {
          const leer = abrir.result
            .transaction('borradores')
            .objectStore('borradores')
            .getAll();
          leer.onerror = () => reject(leer.error);
          leer.onsuccess = () => {
            resolve(leer.result);
            abrir.result.close();
          };
        };
      }),
  );
  expect(
    borradores.some(
      (v) =>
        typeof v === 'string' && v.includes('Cambio pendiente tras revisión'),
    ),
  ).toBe(true);
  expect(
    backend.peticiones.filter((p) => p.endpoint.endsWith('/indice')).length,
  ).toBe(anteriores);
  const otra = await backend.preparar(context, 2);
  backend.opciones.piloto = [1, 2];
  await otra.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  await expect(visor(otra).locator('#hojaSel option')).toHaveCount(19);
  expect(await visor(otra).locator('#ab-n textarea').count()).toBe(0);
  await otra.close();
});

test('el borrado impide que otra pestaña restaure una nota anterior', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const primera = await backend.preparar(context);
  await primera.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  const a = visor(primera);
  await expect(a.locator('#hojaSel option')).toHaveCount(19);
  await expect(primera.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  const segunda = await backend.preparar(context);
  await segunda.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  const b = visor(segunda);
  await expect(b.locator('#hojaSel option')).toHaveCount(19);
  await expect(segunda.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  await a.getByRole('button', { name: 'Progreso', exact: true }).click();
  await a.getByRole('button', { name: 'Borrar todo mi progreso' }).click();
  await a.getByRole('button', { name: 'Sí, borrar todo' }).click();
  await expect
    .poll(() => backend.cuenta(1).borrado, { timeout: 15000 })
    .toBe(1);
  const tab = b.getByRole('button', { name: /Tarjetas y notas/ });
  if (await tab.isVisible()) await tab.click();
  const panel = b.locator('[data-act="acc"][data-k="n"]');
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const teclado = b.locator('[data-act="nmode"][data-v="tecla"]');
  if ((await teclado.getAttribute('aria-pressed')) !== 'true')
    await teclado.click();
  await b.locator('[data-act="tnadd"]').click();
  await b.locator('#ab-n textarea').last().fill('Nota de pestaña anterior');
  await b.locator('#ab-n textarea').last().blur();
  await expect(segunda.getByTestId('estudio-estado')).toContainText(
    'reiniciado',
    { timeout: 15000 },
  );
  expect(
    [...backend.cuenta(1).partes.values()].some((v) =>
      v.j.includes('Nota de pestaña anterior'),
    ),
  ).toBe(false);
});
