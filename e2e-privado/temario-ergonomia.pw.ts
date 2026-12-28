import { expect, test } from '@playwright/test';
import { servidorEstudio } from './estudio.fixture';
import { documentoPdf } from './documento-pdf.fixture';

for (const width of [360, 390]) {
  test(`catálogo y apertura del documento correcto a ${width}px`, async ({
    context,
  }) => {
    const backend = servidorEstudio();
    const page = await backend.preparar(context);
    await page.setViewportSize({ width, height: 800 });
    const tema = {
      id: backend.TEMA,
      numero: 4,
      descripcion: 'Estatutos de prueba',
      modulo: { id: 16, nombre: 'Normativa' },
    };
    const documentos = ['Puentes', 'Saler'].map((descripcion, i) => ({
      id: backend.DOC + i,
      identificador: 'Tema 4',
      descripcion,
      fileName: `documento-${i}.pdf`,
      isDownloadable: true,
      isNew: true,
    }));
    await page.route('**/tema/get-temas', (route) =>
      route.fulfill({ json: [tema] }),
    );
    await page.route('**/documentos/tree', (route) =>
      route.fulfill({
        json: [
          { id: 16, nombre: 'Normativa', temas: [{ ...tema, documentos }] },
        ],
      }),
    );
    await page.route('**/documentos/*/ack', (route) =>
      route.fulfill({ json: {} }),
    );
    await page.route('**/documentos/*/download', (route) =>
      route.fulfill({ contentType: 'application/pdf', body: documentoPdf() }),
    );
    await page.goto(`/app/librillos?tema=${backend.TEMA}&vista=documentos`);
    await expect(
      page.getByRole('heading', { name: 'Mis documentos' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Normativa' }),
    ).toHaveAttribute('aria-expanded', 'true');
    await expect(
      page.getByRole('link', { name: 'Puentes', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Saler', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('combobox', { name: 'Tema', exact: true }),
    ).toHaveCount(0);
    const ack = page.waitForRequest((req) =>
      req.url().endsWith(`/documentos/${backend.DOC + 1}/ack`),
    );
    await page.getByRole('link', { name: 'Saler', exact: true }).click();
    await ack;
    await expect(page).toHaveURL(new RegExp(`doc=${backend.DOC + 1}`));
    await expect(page.getByRole('heading', { name: 'Saler' })).toBeVisible();
  });
}
