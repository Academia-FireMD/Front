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
  await frame.getByRole('button', { name: 'Progreso', exact: true }).click();
  await frame.getByRole('button', { name: 'Sincronizar ahora' }).click();
  await expect
    .poll(
      () =>
        [...backend.cuenta(1).partes.values()].some((v) =>
          v.j.includes('Cambio pendiente sin red'),
        ),
      { timeout: 15000 },
    )
    .toBe(true);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  await frame.getByRole('button', { name: 'Cerrar', exact: true }).click();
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
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect
    .poll(
      () =>
        backend.peticiones.filter((p) => p.endpoint.endsWith('/indice')).length,
    )
    .toBeGreaterThan(anteriores);
  await page
    .getByRole('button', { name: 'Recuperar trabajo anterior' })
    .click();
  await expect(
    page.getByText('Cambio pendiente tras revisión', { exact: true }),
  ).toBeVisible();
  expect(
    [...backend.cuenta(1).partes.values()].some((v) =>
      v.j.includes('Cambio pendiente tras revisión'),
    ),
  ).toBe(false);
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

test('la migración conserva una nota R07 pendiente sin reemplazar la nota remota', async ({
  browser,
}) => {
  const backend = servidorEstudio();
  const options = { baseURL: test.info().project.use.baseURL };
  const remoto = await browser.newContext(options);
  const local = await browser.newContext(options);
  try {
    const abrir = async (context: typeof local) => {
      const page = await backend.preparar(context);
      await page.goto(
        `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
      );
      await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
      await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
        'data-estado',
        'saved',
      );
      return page;
    };
    const notas = async (page: Awaited<ReturnType<typeof abrir>>) => {
      const frame = visor(page);
      await frame.locator('#hojaSel').selectOption('1');
      const tab = frame.getByRole('button', { name: /Tarjetas y notas/ });
      if (await tab.isVisible()) await tab.click();
      const panel = frame.locator('[data-act="acc"][data-k="n"]');
      if ((await panel.getAttribute('aria-expanded')) !== 'true')
        await panel.click();
      const teclado = frame.locator('[data-act="nmode"][data-v="tecla"]');
      if ((await teclado.getAttribute('aria-pressed')) !== 'true')
        await teclado.click();
      return frame;
    };
    const otra = await abrir(remoto);
    const fOtra = await notas(otra);
    await fOtra.locator('[data-act="tnadd"]').click();
    await fOtra
      .locator('#ab-n textarea')
      .last()
      .fill('Nota del otro dispositivo');
    await fOtra.locator('#ab-n textarea').last().blur();
    await expect
      .poll(() =>
        [...backend.cuenta(1).partes.values()].some((v) =>
          v.j.includes('Nota del otro dispositivo'),
        ),
      )
      .toBe(true);
    const page = await abrir(local);
    const f = await notas(page);
    await expect(f.locator('#ab-n textarea').last()).toHaveValue(
      'Nota del otro dispositivo',
    );
    backend.opciones.offline = true;
    await f
      .locator('#ab-n textarea')
      .last()
      .fill('Nota R07 sin red para recuperar');
    await f.locator('#ab-n textarea').last().blur();
    await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
      'data-estado',
      'offline',
      { timeout: 15000 },
    );
    backend.opciones.offline = false;
    backend.opciones.dinamica = 'R12';
    await page.reload();
    await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
    await page
      .getByRole('button', { name: 'Recuperar trabajo anterior' })
      .click();
    await expect(
      page.getByText('Nota R07 sin red para recuperar', { exact: true }),
    ).toBeVisible();
    expect(
      [...backend.cuenta(1).partes.values()].some((v) =>
        v.j.includes('Nota del otro dispositivo'),
      ),
    ).toBe(true);
    expect(
      [...backend.cuenta(1).partes.values()].some((v) =>
        v.j.includes('Nota R07 sin red para recuperar'),
      ),
    ).toBe(false);
    await page.reload();
    await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
    await page
      .getByRole('button', { name: 'Recuperar trabajo anterior' })
      .click();
    await expect(
      page.getByText('Nota R07 sin red para recuperar', { exact: true }),
    ).toHaveCount(1);
    backend.opciones.piloto = [1, 2];
    const otraCuenta = await backend.preparar(local, 2);
    await otraCuenta.goto(
      `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
    );
    await expect(visor(otraCuenta).locator('#hojaSel option')).toHaveCount(19);
    await expect(
      otraCuenta.getByRole('button', { name: 'Recuperar trabajo anterior' }),
    ).toHaveCount(0);
  } finally {
    await remoto.close();
    await local.close();
  }
});

test('R12 admite partes UTF-8 grandes y conserva las válidas si otra excede el límite', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  const frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  const result = await frame.locator('body').evaluate(async () => {
    const api = (window as any).TF_LIBRILLO;
    const j = JSON.stringify({ texto: 'á'.repeat(650000) });
    const enorme = JSON.stringify({ texto: 'á'.repeat(750000) });
    const result = await api.guardar(
      'doc',
      {
        notas111: { j, at: 100, base: 0 },
        notas222: { j: enorme, at: 100, base: 0 },
        notas333: { j: '{"nota":"válida"}', at: 100, base: 0 },
      },
      0,
    );
    return { bytes: new TextEncoder().encode(j).length, result };
  });
  expect(result.bytes).toBeGreaterThan(1_048_576);
  expect(result.result.notas111.ok).toBe(true);
  expect(result.result.notas222).toMatchObject({ ok: false, big: true });
  expect(result.result.notas333.ok).toBe(true);
  expect(backend.cuenta(1).partes.has('notas111')).toBe(true);
  expect(backend.cuenta(1).partes.has('notas222')).toBe(false);
  expect(backend.cuenta(1).partes.has('notas333')).toBe(true);
});

test('la migración no recupera progreso antes de confirmar un borrado R07 pendiente', async ({
  context,
}) => {
  const backend = servidorEstudio();
  const page = await backend.preparar(context);
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  let frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  backend.opciones.offline = true;
  await frame.getByRole('button', { name: 'Progreso', exact: true }).click();
  await frame.getByRole('button', { name: 'Borrar todo mi progreso' }).click();
  await frame.getByRole('button', { name: 'Sí, borrar todo' }).click();
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'offline',
    { timeout: 15000 },
  );
  backend.opciones.dinamica = 'R12';
  await page.reload();
  await expect(
    page.getByText(
      'Hay un borrado pendiente. Conecta el dispositivo y vuelve a intentarlo.',
    ),
  ).toBeVisible();
  expect(backend.cuenta(1).borrado).toBe(0);
  backend.opciones.offline = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect.poll(() => backend.cuenta(1).borrado).toBe(1);
});

test('una nota demasiado grande queda pendiente y otra hoja se sincroniza', async ({
  context,
}) => {
  test.setTimeout(90000);
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  const frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'saved',
  );
  const tab = frame.getByRole('button', { name: /Tarjetas y notas/ });
  if (await tab.isVisible()) await tab.click();
  const panel = frame.locator('[data-act="acc"][data-k="n"]');
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const teclado = frame.locator('[data-act="nmode"][data-v="tecla"]');
  if ((await teclado.getAttribute('aria-pressed')) !== 'true')
    await teclado.click();
  await frame.locator('[data-act="tnadd"]').click();
  await frame.locator('#ab-n textarea').last().fill('á'.repeat(760000));
  await frame.locator('#ab-n textarea').last().blur();
  const longitudInicial = await frame
    .locator('#ab-n textarea')
    .last()
    .inputValue()
    .then((v) => v.length);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'limited',
    { timeout: 30000 },
  );
  await frame.locator('#hojaSel').selectOption('1');
  await frame.locator('[data-act="tnadd"]').click();
  await frame.locator('#ab-n textarea').last().fill('Otra hoja sí se guarda');
  await frame.locator('#ab-n textarea').last().blur();
  await expect
    .poll(
      () =>
        [...backend.cuenta(1).partes.values()].some((v) =>
          v.j.includes('Otra hoja sí se guarda'),
        ),
      { timeout: 30000 },
    )
    .toBe(true);
  await expect(page.getByTestId('estudio-estado')).toHaveAttribute(
    'data-estado',
    'limited',
  );
  await page.reload();
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await frame.locator('#hojaSel').selectOption('0');
  const finalNota = await frame.locator('#ab-n textarea').last().inputValue();
  expect(longitudInicial).toBe(760000);
  expect(finalNota === 'á'.repeat(760000)).toBe(true);
});
