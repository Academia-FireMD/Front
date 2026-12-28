import { salidaCampus } from './librillo-salida.fixture';
import { expect, test } from '@playwright/test';
import alumnoFixture from '../e2e/fixtures/user-alumno.json';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { servidorEstudio, visor } from './estudio.fixture';

test('el árbol distingue oposición y material común y abre un R12 sin PDF', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  const page = await backend.preparar(context);
  await page.route('**/user/profile', (route) =>
    route.fulfill({
      json: {
        ...alumnoFixture,
        email: 'cuenta-1@example.test',
        suscripciones: [
          { ...alumnoFixture.suscripciones[0], oposicion: 'ALICANTE_CPBA' },
          {
            ...alumnoFixture.suscripciones[0],
            id: 2,
            oposicion: 'VALENCIA_AYUNTAMIENTO',
          },
        ],
      },
    }),
  );
  const doc = {
    id: backend.DOC,
    identificador: 'Documento común',
    url: null,
    fileName: null,
    isDownloadable: false,
    isNew: false,
    librillo: { edicion: 'R12', titulo: 'Estatutos' },
  };
  await page.route('**/documentos/tree', (route) =>
    route.fulfill({
      json: [
        {
          id: 16,
          nombre: 'Específico',
          relevancia: ['ALICANTE_CPBA'],
          temas: [
            {
              id: backend.TEMA,
              numero: 1,
              descripcion: 'Estatutos',
              documentos: [
                { ...doc, id: 705, identificador: 'Específico Alicante' },
              ],
            },
          ],
        },
        {
          id: 17,
          nombre: 'Común',
          relevancia: ['ALICANTE_CPBA', 'VALENCIA_AYUNTAMIENTO'],
          temas: [
            {
              id: 912,
              numero: 2,
              descripcion: 'Material general',
              documentos: [doc],
            },
          ],
        },
      ],
    }),
  );
  await page.goto('/app/librillos?vista=documentos');
  const alicante = page.getByRole('button', { name: /Consorcio de Alicante/ });
  const valencia = page.getByRole('button', {
    name: /Ayuntamiento de Valencia/,
  });
  await expect(alicante.locator('img')).toHaveAttribute('src', /alicante\.png/);
  await expect(valencia.locator('img')).toHaveAttribute('src', /valencia\.png/);
  const carpeta =
    process.env['ESTUDIO_QA_CAPTURAS'] ?? test.info().outputPath('capturas');
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  for (const [width, height] of [
    [820, 1180],
    [1180, 820],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(
      page.getByRole('heading', { name: 'Elige tu temario' }),
    ).toBeVisible();
    const cajaA = await alicante.boundingBox();
    const cajaB = await valencia.boundingBox();
    expect(cajaA!.y).toBe(cajaB!.y);
    expect(cajaB!.x).toBeGreaterThan(cajaA!.x + cajaA!.width);
    await page.screenshot({
      path: join(carpeta, `catalogo-dos-oposiciones-${width}x${height}.png`),
    });
  }
  await alicante.click();
  await page.getByRole('button', { name: 'Común', exact: true }).click();
  await page.getByRole('button', { name: '2 · Material general' }).click();
  const comun = page.getByRole('link', { name: 'Estatutos', exact: true });
  await expect(comun).toBeVisible();
  const href = await comun.getAttribute('href');
  const acciones = comun.locator('..');
  await expect(
    acciones.getByRole('button', { name: /^Abrir PDF/ }),
  ).toHaveCount(0);
  await expect(acciones.getByRole('button', { name: 'Descargar' })).toHaveCount(
    0,
  );
  await comun.click();
  await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
  await visor(page).locator('#hojaSel').selectOption('1');
  await expect(page.locator('.lateral-bar')).toBeHidden();
  await salidaCampus(visor(page)).click();
  await expect(page.locator('.lateral-bar')).toBeVisible();
  await expect(
    page.getByText(/Hoja 2 de 19 · \d+ de \d+ preguntas contestadas/),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Estatutos', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Consorcio de Alicante' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Mis oposiciones' }).click();
  await page.getByRole('button', { name: /Ayuntamiento de Valencia/ }).click();
  await page.getByRole('button', { name: 'Común', exact: true }).click();
  await page.getByRole('button', { name: '2 · Material general' }).click();
  await expect(
    page.getByRole('link', { name: 'Estatutos', exact: true }),
  ).toHaveAttribute('href', href!);
  await page.getByRole('link', { name: 'Estatutos', exact: true }).click();
  await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
  await expect(page.locator('.lateral-bar')).toBeHidden();
  await salidaCampus(visor(page)).click();
  await expect(page.locator('.lateral-bar')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Ayuntamiento de Valencia' }),
  ).toBeVisible();
  await page
    .getByRole('searchbox', { name: 'Buscar documentos' })
    .fill('Documento común');
  await expect(
    page.getByRole('link', { name: 'Estatutos', exact: true }),
  ).toHaveCount(1);
});

test('una oposición presenta sus documentos específicos y comunes en una sola portada', async ({
  context,
}) => {
  const backend = servidorEstudio();
  const page = await backend.preparar(context);
  await page.route('**/user/profile', (route) =>
    route.fulfill({
      json: {
        ...alumnoFixture,
        email: 'cuenta-1@example.test',
        suscripciones: [
          { ...alumnoFixture.suscripciones[0], oposicion: 'ALICANTE_CPBA' },
        ],
      },
    }),
  );
  const doc = {
    id: backend.DOC,
    identificador: 'Documento común',
    isDownloadable: true,
    fileName: 'qa.pdf',
    isNew: false,
  };
  await page.route('**/documentos/tree', (route) =>
    route.fulfill({
      json: [
        {
          id: 16,
          nombre: 'Específico',
          relevancia: ['ALICANTE_CPBA'],
          temas: [
            {
              id: backend.TEMA,
              numero: 1,
              descripcion: 'Estatutos',
              documentos: [doc],
            },
          ],
        },
        {
          id: 17,
          nombre: 'Común',
          relevancia: ['ALICANTE_CPBA', 'VALENCIA_AYUNTAMIENTO'],
          temas: [
            {
              id: 912,
              numero: 2,
              descripcion: 'Material general',
              documentos: [{ ...doc, id: 705 }],
            },
          ],
        },
      ],
    }),
  );
  await page.goto('/app/librillos?vista=documentos');
  await expect(
    page.getByRole('button', { name: /Consorcio de Alicante/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Ayuntamiento de Valencia/ }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: /Consorcio de Alicante/ }).click();
  await expect(
    page.getByRole('button', { name: 'Específico', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Común', exact: true }),
  ).toBeVisible();
});

for (const width of [390, 1180]) {
  test(`Temario devuelve al documento R12 con filtro y también desde URL directa a ${width}px`, async ({
    context,
  }) => {
    const backend = servidorEstudio();
    backend.opciones.dinamica = 'R12';
    const page = await backend.preparar(context);
    await page.setViewportSize({ width, height: 820 });
    await page.route('**/documentos/tree', (route) =>
      route.fulfill({
        json: [
          {
            id: 16,
            nombre: 'Normativa',
            temas: [
              {
                id: backend.TEMA,
                numero: 4,
                descripcion: 'Estatutos de prueba',
                documentos: [
                  {
                    id: backend.DOC,
                    identificador: 'Documento R12',
                    isDownloadable: false,
                    librillo: { edicion: 'R12', titulo: 'Estatutos' },
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    const menuTemario = async () => {
      await expect(
        page.locator('app-layout > .grid > .lateral-bar'),
      ).toBeHidden();
      await salidaCampus(visor(page)).click();
    };
    await page.goto('/app/librillos?vista=documentos');
    const buscar = page.getByRole('searchbox', { name: 'Buscar documentos' });
    await buscar.fill('Documento R12');
    const enlace = page.getByRole('link', {
      name: 'Estatutos',
      exact: true,
    });
    await enlace.click();
    await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
    await menuTemario();
    await expect(buscar).toHaveValue('Documento R12');
    await expect(enlace).toBeFocused();
    await enlace.click();
    await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
    await page.goBack();
    await expect(buscar).toHaveValue('Documento R12');
    await expect(enlace).toBeFocused();
    await buscar.fill('');
    await expect(buscar).toHaveValue('');
    const modulo = page.getByRole('button', { name: 'Normativa', exact: true });
    await expect(modulo).toHaveAttribute('aria-expanded', 'false');
    await modulo.click();
    const tema = page.getByRole('button', {
      name: '4 · Estatutos de prueba',
      exact: true,
    });
    await expect(tema).toHaveAttribute('aria-expanded', 'false');
    await tema.click();
    await enlace.click();
    await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
    await menuTemario();
    await expect(modulo).toHaveAttribute('aria-expanded', 'true');
    await expect(tema).toHaveAttribute('aria-expanded', 'true');
    await expect(enlace).toBeFocused();
    await page.goto(
      `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
    );
    await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
    await menuTemario();
    await expect(
      page.getByRole('link', { name: 'Estatutos', exact: true }),
    ).toBeFocused();
    await expect(
      page.getByRole('button', { name: 'Normativa', exact: true }),
    ).toHaveAttribute('aria-expanded', 'true');
  });
}
