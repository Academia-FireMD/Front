import { salidaCampus } from './librillo-salida.fixture';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  const fuente = readFileSync(
    'src/app/estudio/fuentes-r12/fuentes.frame',
    'utf8',
  );
  const original = await context.newPage();
  // Se conserva el motor y la hoja originales. Igualamos únicamente los
  // recursos tipográficos y el acceso de retorno, sin realizar tráfico externo.
  await original.setContent(
    readFileSync(process.env['ESTUDIO_QA_R12_HTML']!, 'utf8')
      .replace('font-src https://fonts.gstatic.com;', 'font-src data:;')
      .replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi, '')
      .replace(
        '<head>',
        () =>
          `<head><style>${fuente}</style><script>window.TF_HOME=()=>{};</script>`,
      ),
  );
  // Igualamos sólo el cambio de navegación solicitado: retirar el botón
  // paralelo y conservar el logo como control nativo táctil (44 px). Esto
  // permite comparar exactamente la geometría restante, sin tolerancias.
  await original.locator('#homeBtn').evaluate((boton) => boton.remove());
  await original.locator('.bar .logo').evaluate((logo) => {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'r12-logo-salida';
    boton.setAttribute('aria-label', 'Técnika Fire — Volver al campus');
    logo.before(boton);
    boton.append(logo);
  });
  await original.addStyleTag({
    content:
      '.bar .r12-logo-salida { display:flex; align-items:center; flex:none; min-height:44px; border:0; padding:0; background:transparent; cursor:pointer; }',
  });
  const medidas: Record<string, unknown> = {};
  for (const [width, height] of [
    [820, 1180],
    [1180, 820],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });

    const lector = page.getByTestId('estudio-iframe');
    await expect(salidaCampus(page)).toHaveCount(0);
    await expect(salidaCampus(frame)).toBeVisible();
    await expect
      .poll(async () => {
        const r = await lector.boundingBox();
        return (
          !!r &&
          Math.round(r.width) === width &&
          r.y === 0 &&
          Math.round(r.y + r.height) === height
        );
      })
      .toBe(true);
    const area = (await lector.boundingBox())!;
    await original.setViewportSize({ width, height: Math.round(area.height) });
    await expect(frame.locator('#homeBtn')).toHaveCount(0);
    await expect(frame.locator('button.r12-logo-salida')).toHaveCount(1);
    for (const selector of ['#thmBtn', 'button.r12-logo-salida .logo'])
      await expect(frame.locator(selector)).toBeVisible();
    await expect(page.getByTestId('estudio-volver')).toHaveCount(0);
    await expect(page.locator('app-appearance-toggle')).toHaveCount(0);
    await expect(page.locator('.lateral-bar')).toBeHidden();
    await expect(frame.locator('#hojaSel')).toHaveValue('0');
    await expect(frame.locator('#pText .sheet.cur')).toBeVisible();
    await expect(frame.locator('.bar .doc')).toHaveCSS(
      'display',
      width === 390 ? 'none' : 'flex',
    );
    if (width >= 1100) {
      await expect(frame.locator('#pTest')).toBeVisible();
      await expect(frame.locator('#pCards')).toBeVisible();
    } else {
      await expect(frame.locator('#pTest')).toBeHidden();
      await expect(frame.locator('#pCards')).toBeHidden();
    }
    if (width >= 1360) await expect(frame.locator('#sync')).toBeVisible();
    else await expect(frame.locator('#sync')).toBeHidden();

    const obtener = async (documento: typeof original | typeof frame) =>
      documento.locator('html').evaluate(async () => {
        const fuentes = await Promise.all([
          document.fonts.load('700 24px "Barlow Condensed"'),
          document.fonts.load('500 23px "Caveat"'),
          document.fonts.load('400 15px "Open Sans"'),
        ]);
        await document.fonts.ready;
        const rect = (selector: string) => {
          const r = document.querySelector(selector)!.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height].map(
            (v) => Math.round(v * 100) / 100,
          );
        };
        const scroll = document.querySelector('#pText')!;
        scroll.scrollTo({ top: 0, behavior: 'instant' });
        await new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        );
        return {
          fonts: fuentes.map((f) => f.length),
          cabecera: rect('.bar'),
          centro: rect('#pText'),
          hoja: rect('.sheet.cur'),
          contenido: rect('.sheet.cur .body'),
          texto: document.querySelector('.sheet.cur .body')!.textContent,
        };
      });
    const real = await obtener(frame);
    const referencia = await obtener(original);
    expect(real.fonts.every((n) => n > 0)).toBe(true);
    expect(referencia.fonts).toEqual(real.fonts);
    if (width === 820 || width === 1180) {
      expect(real).toEqual(referencia);
    }
    medidas[`${width}x${height}`] = { real, referencia };
    await page.screenshot({
      path: join(carpeta, `estatutos-integrado-${width}x${height}.png`),
    });
    await original.screenshot({
      path: join(carpeta, `estatutos-original-${width}x${height}.png`),
    });
  }
  writeFileSync(
    join(carpeta, 'medidas-estatutos.json'),
    JSON.stringify(medidas, null, 2),
  );
  await original.close();
  await frame.locator('#hojaSel').selectOption('1');
  await frame.locator('body').evaluate(() => {
    (window as any).__qa_instancia = 'misma';
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.lateral-bar')).toBeHidden();
  await expect(frame.locator('#hojaSel')).toHaveValue('1');
  expect(
    await frame.locator('body').evaluate(() => (window as any).__qa_instancia),
  ).toBe('misma');
});

test('la hoja sigue visible al abrir de nuevo el lector inmersivo', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  const ruta = `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`;
  const frame = visor(page);
  const selector = frame.locator('#hojaSel');
  const comprobarHoja = async () => {
    await expect(selector).toHaveValue('2');
    await expect
      .poll(() =>
        frame.locator('.sheet[data-h="2"]').evaluate((el) => {
          const area = document
            .querySelector('#pText')!
            .getBoundingClientRect();
          const hoja = el.getBoundingClientRect();
          return hoja.bottom > area.top + 60 && hoja.top < area.bottom;
        }),
      )
      .toBe(true);
  };
  await page.goto(ruta);
  await expect(selector.locator('option')).toHaveCount(19);
  const inicial = backend.cuenta(1).partes.get('pos')?.j;
  await selector.selectOption('2');
  await comprobarHoja();
  await expect
    .poll(() => {
      const pos = backend.cuenta(1).partes.get('pos')?.j;
      return !!pos && pos !== inicial && !!JSON.parse(pos).hoja;
    })
    .toBe(true);
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    await page.goto(ruta);
    await expect(page.getByTestId('estudio-workspace')).toHaveAttribute(
      'data-estado',
      'saved',
    );
    await expect(page.locator('.lateral-bar')).toBeHidden();
    await page.setViewportSize({ width: 820, height: 1180 });
    await comprobarHoja();
    await page.setViewportSize({ width: 1440, height: 900 });
    await comprobarHoja();
  }
});

test('la cabecera R12 conserva el tema, PDF disponible y vuelta al campus', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  const base = `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`;
  const preferidas: string[] = [];
  const capturas = process.env['ESTUDIO_QA_CAPTURAS'];
  await page.route('**/user/profile/apariencia', async (route) => {
    const { aparienciaCampus } = route.request().postDataJSON();
    preferidas.push(aparienciaCampus);
    await route.fulfill({ json: { aparienciaCampus } });
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(base);
  const frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(frame.locator('#pdfOriginalBtn')).toHaveCount(0);
  await expect(frame.locator('html')).toHaveAttribute(
    'data-campus-preference',
    'system',
  );
  await frame.locator('#hojaSel').selectOption('1');
  await frame.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(frame.locator('html')).toHaveAttribute(
    'data-campus-preference',
    'dark',
  );
  await expect.poll(() => preferidas).toEqual(['dark']);
  if (capturas)
    await page.screenshot({
      path: join(capturas, 'estatutos-oscuro-1180x820.png'),
    });
  await frame.getByRole('button', { name: 'Progreso', exact: true }).click();
  await expect(
    frame.getByRole('button', { name: 'Oscuro', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  if (capturas)
    await page.screenshot({
      path: join(capturas, 'estatutos-ajustes-1180x820.png'),
    });
  await frame.getByRole('button', { name: 'Automático', exact: true }).click();
  await expect(frame.locator('html')).toHaveAttribute(
    'data-campus-preference',
    'system',
  );
  await expect(
    frame.getByRole('button', { name: 'Automático', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => preferidas).toEqual(['dark', 'system']);
  await frame.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(frame.locator('#hojaSel')).toHaveValue('1');
  await salidaCampus(frame).click();
  await expect(page).toHaveURL(/\/app\/librillos\?/);
  await expect(page.locator('.lateral-bar')).toBeVisible();
  await page.goto(base + '&original=pdf');
  await expect(frame.locator('#hojaSel')).toBeVisible();
  await expect(
    frame.getByRole('button', { name: 'Abrir PDF original' }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      frame.locator('.bar').evaluate((el) => {
        const b = el.getBoundingClientRect(),
          titulo = el.querySelector('.doc')!.getBoundingClientRect();
        return (
          b.height === 65 &&
          titulo.width > 0 &&
          el.scrollWidth <= el.clientWidth
        );
      }),
    )
    .toBe(true);
  if (capturas)
    await page.screenshot({
      path: join(capturas, 'estatutos-canonico-textual-1180x820.png'),
    });
  await salidaCampus(frame).press('Enter');
  await expect(page).toHaveURL(/\/app\/librillos\?/);
});

test('R12 conserva la marca personalizada sin recursos externos en el iframe', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.route('**/api/app-config', (route) =>
    route.fulfill({
      json: {
        appName: 'QA Academia',
        primaryColor: '#1f5488',
        secondaryColor: '#004e89',
        darkPrimaryColor: '#75a9d8',
        darkBackgroundColor: '#132033',
        darkSurfaceColor: '#24334b',
        updatedAt: new Date(0).toISOString(),
        logoUrl: '/logo-r12-qa.png',
      },
    }),
  );
  await page.route('**/logo-r12-qa.png', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: readFileSync('public/white_logo.png'),
    }),
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  const frame = visor(page);
  await expect(frame.locator('#hojaSel option')).toHaveCount(19);
  await expect(frame.locator('.bar .logo[data-campus-marca]')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/,
  );
  await expect(frame.locator('.bar .logo')).toHaveJSProperty('complete', true);
  await expect(frame.locator('.bar .hot')).toHaveCSS(
    'background-color',
    'rgb(31, 84, 136)',
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(frame.locator('.bar .hot')).toHaveCSS(
    'background-color',
    'rgb(117, 169, 216)',
  );
  await expect(frame.locator('body')).toHaveCSS(
    'background-color',
    'rgb(19, 32, 51)',
  );
  await expect(frame.locator('.sheet.cur .paper')).toHaveCSS(
    'background-color',
    'rgb(36, 51, 75)',
  );
});
