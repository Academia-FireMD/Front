import { expect, test } from '@playwright/test';
import alumnoFixture from '../e2e/fixtures/user-alumno.json';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { servidorEstudio, visor } from './estudio.fixture';

const rutaR12 = process.env['ESTUDIO_QA_R12_HTML'];
if (!rutaR12)
  throw new Error(
    'Indica ESTUDIO_QA_R12_HTML con el HTML privado generado por Server.',
  );
const html = readFileSync(rutaR12, 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => m[1])
  .find((s) => s.startsWith('window.TF_R12_PREVIEW'))!;
let fuente: any, claves: any;
runInNewContext(script, {
  window: {
    TF_BOOT: (documento: unknown, ids: unknown) => {
      fuente = documento;
      claves = ids;
    },
  },
});

test('el editor guarda y publica sin exponer el borrador al alumno', async ({
  browser,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  let publicado = structuredClone(fuente),
    borrador: any = null,
    revision = 'rev-inicial',
    contenido = 'contenido-inicial';
  let clavesPublicadas = structuredClone(claves);
  const render = (doc: any, preview: boolean) =>
    html
      .replace(
        script,
        `window.TF_R12_PREVIEW=${preview};window.TF_BOOT(${JSON.stringify(doc).replaceAll('<', '\\u003c')},${JSON.stringify(clavesPublicadas)});`,
      )
      .replace(
        /(<meta name="tf-librillo-contenido" content=")[^"]+/,
        `$1${preview ? revision : contenido}`,
      );
  const adminContext = await browser.newContext();
  const alumnoContext = await browser.newContext();
  try {
    const admin = await backend.preparar(adminContext, 1, 'ADMIN');
    const alumno = await backend.preparar(alumnoContext, 1, 'ALUMNO');
    await admin.route('**/user/profile', route => route.fulfill({ json: { ...alumnoFixture, id: 1, rol: 'ADMIN', aparienciaCampus: 'system' } }));
    await admin.route('**/documentos/administracion', (route) =>
      route.fulfill({
        json: {
          data: [
            {
              id: backend.DOC,
              temaId: backend.TEMA,
              identificador: 'Estatutos R12',
              librillo: { edicion: 'R12', titulo: 'Estatutos' },
              isPublicado: true,
            },
          ],
          pagination: { count: 1, take: 10, skip: 0, searchTerm: '' },
        },
      }),
    );
    await admin.route(
      `**/documentos/${backend.DOC}/librillo/editor-r12`,
      (route) => {
        if (route.request().method() === 'GET')
          return route.fulfill({
            json: {
              documento: borrador ?? publicado,
              revision,
              publicado: !borrador,
            },
          });
        const body = route.request().postDataJSON();
        if (body.revision !== revision)
          return route.fulfill({
            status: 409,
            json: { error: 'librillo_revision_editorial' },
          });
        expect(body.documento.id).toBe(fuente.id);
        expect(body.documento.hojas[0].test[0].trampa).toBe(
          fuente.hojas[0].test[0].trampa,
        );
        expect(body.documento.fuente).toBe(fuente.fuente);
        revision = revision + '-s';
        if (body.accion === 'borrador') borrador = body.documento;
        else {
          publicado = body.documento;
          borrador = null;
          contenido = contenido + '-s';
          clavesPublicadas[0].test[0] = 't0-0-correccion';
        }
        return route.fulfill({
          json: {
            documento: borrador ?? publicado,
            revision,
            publicado: !borrador,
          },
        });
      },
    );
    for (const page of [admin, alumno])
      await page.route(
        `**/documentos/${backend.DOC}/librillo/app**`,
        (route) => {
          const preview =
            new URL(route.request().url()).searchParams.get('vista') ===
            'borrador';
          return route.fulfill({
            body: render(
              preview ? (borrador ?? publicado) : publicado,
              preview,
            ),
            contentType: 'text/html',
          });
        },
      );
    // Los endpoints de progreso validan el token de contenido del HTML de cada revisión.
    backend.opciones.contenidoRevision = contenido;
    await alumno.goto(
      `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
    );
    const lector = visor(alumno);
    await expect(lector.locator('#hojaSel option')).toHaveCount(19);
    await lector.locator('#ab-t [data-act="ans"]').first().click();
    await expect(lector.locator('#ab-t .fb')).toContainText(
      fuente.hojas[0].test[0].exp,
    );
    await expect
      .poll(() => [...backend.cuenta(1).partes.keys()].includes('prog'), {
        timeout: 15000,
      })
      .toBe(true);
    await expect
      .poll(
        () =>
          alumno.evaluate(
            () =>
              new Promise<unknown>((resolve, reject) => {
                const request = indexedDB.open('tf-estudio');
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                  const get = request.result
                    .transaction('borradores')
                    .objectStore('borradores')
                    .get('1:0:librillo:704:r12:pendiente');
                  get.onsuccess = () => {
                    resolve(get.result);
                    request.result.close();
                  };
                  get.onerror = () => reject(get.error);
                };
              }),
          ),
        { timeout: 15000 },
      )
      .toBe('0');
    await admin.goto('/app/documentacion');
    await admin
      .getByRole('link', { name: 'Editar Librillo R12 de Estatutos R12' })
      .click();
    await admin.getByLabel('Hoja', { exact: true }).selectOption({ index: 1 });
    await expect(admin.getByLabel('Hoja', { exact: true })).toHaveValue('1: 1');
    await admin.getByLabel('Hoja', { exact: true }).selectOption({ index: 0 });
    const texto = admin.getByLabel('Bloque 1', { exact: true });
    await texto.fill((await texto.inputValue()) + ' ');
    await admin
      .getByRole('group', { name: 'Tarjeta 1', exact: true })
      .getByLabel('Anverso')
      .fill('Tarjeta corregida');
    await admin
      .getByRole('group', { name: 'Dato 1', exact: true })
      .getByLabel('Valor correcto')
      .fill('Grupo I revisado');
    await admin
      .getByRole('group', { name: 'Subrayado 1', exact: true })
      .getByLabel('Dificultad')
      .selectOption({ index: 0 });
    const pregunta = admin.getByRole('group', {
      name: 'Pregunta 1',
      exact: true,
    });
    await pregunta
      .getByLabel('Explicación')
      .fill('Solución editorial actualizada');
    await pregunta
      .getByLabel('Fragmento 1')
      .fill('la Diputación Provincial de Alicante');
    await pregunta.getByLabel('Respuesta correcta').selectOption({ index: 2 });
    await admin.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(admin.getByRole('status')).toContainText('Borrador guardado');
    expect(publicado.hojas[0].test[0].exp).toBe(fuente.hojas[0].test[0].exp);
    await admin
      .getByRole('button', { name: 'Vista previa', exact: true })
      .click();
    const previa = admin.frameLocator(
      'iframe[title="Vista previa privada del Librillo"]',
    );
    await expect(previa.locator('#hojaSel option')).toHaveCount(19);
    await expect(previa.locator('.bar .logo, #thmBtn')).toHaveCount(0);
    await previa.locator('#hojaSel').selectOption('1');
    await previa.locator('#hojaSel').focus();
    await admin.emulateMedia({ colorScheme: 'dark' });
    await expect(previa.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(previa.locator('#hojaSel')).toHaveValue('1');
    await expect(previa.locator('#hojaSel')).toBeFocused();
    await admin.emulateMedia({ colorScheme: 'light' });
    await expect(previa.locator('html')).toHaveAttribute('data-theme', 'light');
    await previa.locator('#hojaSel').selectOption('0');
    await previa.locator('#ab-t [data-act="ans"]').first().click();
    await expect(previa.locator('#ab-t .fb')).toContainText(
      'Solución editorial actualizada',
    );
    await alumno.reload();
    await expect(lector.locator('#ab-t .fb')).toContainText(
      fuente.hojas[0].test[0].exp,
    );
    await admin.getByRole('button', { name: 'Volver a edición' }).click();
    await admin.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(admin.getByRole('status')).toContainText('Cambios publicados');
    backend.opciones.contenidoRevision = contenido;
    await alumno.reload();
    await expect(lector.locator('#hojaSel option')).toHaveCount(19);
    await expect(
      alumno.getByRole('button', { name: 'Recuperar trabajo anterior' }),
    ).toHaveCount(0);
    await lector.locator('#ab-t [data-act="ans"]').first().click();
    await expect(lector.locator('#ab-t .fb')).toContainText(
      'Solución editorial actualizada',
    );
    await pregunta.getByLabel('Explicación').fill('Trabajo sin sobrescribir');
    revision = 'revision-concurrente';
    await admin.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(admin.getByRole('alert')).toContainText('Otra persona');
    await expect(pregunta.getByLabel('Explicación')).toHaveValue(
      'Trabajo sin sobrescribir',
    );
    await expect(
      admin.getByRole('button', { name: 'Publicar', exact: true }),
    ).toBeDisabled();
  } finally {
    await adminContext.close();
    await alumnoContext.close();
  }
});
