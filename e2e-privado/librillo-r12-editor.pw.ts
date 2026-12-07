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
  const render = (doc: any, preview: boolean) => {
    const ids = doc.hojas.map((h: any, hi: number) =>
      Object.fromEntries(
        ['test', 'cards', 'datos'].map((tipo) => [
          tipo,
          (h[tipo] ?? []).map(
            (_: any, i: number) =>
              clavesPublicadas[hi][tipo][i] ?? `${tipo}-${hi}-${i}-borrador`,
          ),
        ]),
      ),
    );
    return html
      .replace(
        script,
        `window.TF_R12_PREVIEW=${preview};window.TF_BOOT(${JSON.stringify(doc).replaceAll('<', '\\u003c')},${JSON.stringify(ids)});`,
      )
      .replace(
        /(<meta name="tf-librillo-contenido" content=")[^"]+/,
        `$1${preview ? revision : contenido}`,
      );
  };
  const adminContext = await browser.newContext({
    viewport: { width: 1180, height: 820 },
  });
  const alumnoContext = await browser.newContext();
  try {
    const admin = await backend.preparar(adminContext, 1, 'ADMIN');
    const alumno = await backend.preparar(alumnoContext, 1, 'ALUMNO');
    const peticionesPrivadas: string[] = [];
    admin.on('request', (request) => {
      if (
        /\/librillo\/(indice|leer|guardar|reto|ranking|compartido|compartir)(?:[/?]|$)/.test(
          request.url(),
        )
      )
        peticionesPrivadas.push(request.url());
    });
    await admin.route('**/user/profile', (route) =>
      route.fulfill({
        json: {
          ...alumnoFixture,
          id: 1,
          rol: 'ADMIN',
          aparienciaCampus: 'system',
        },
      }),
    );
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
    const previa = admin.frameLocator(
      'iframe[title="Vista privada del Librillo R12"]',
    );
    await expect(previa.locator('#hojaSel option')).toHaveCount(19);
    await expect(previa.locator('html')).toHaveClass(/r12-editorial/);
    const geometria = async (ancho: number, alto: number) => {
      const host = await admin.locator('.editor-librillo-r12').boundingBox();
      expect(host).toEqual({ x: 0, y: 0, width: ancho, height: alto });
      const frame = await admin
        .locator('iframe[title="Vista privada del Librillo R12"]')
        .boundingBox();
      expect(frame?.width).toBe(ancho);
      expect((frame?.y ?? 0) + (frame?.height ?? 0)).toBe(alto);
    };
    await geometria(1180, 820);
    await previa.locator('#hojaSel').selectOption('1');
    await expect(previa.locator('#hojaSel')).toHaveValue('1');
    await previa.locator('#hojaSel').selectOption('0');
    const modo = admin.getByRole('button', { name: 'Vista alumno' });
    const dialogo = admin.getByRole('dialog');
    const guardar = async () => {
      await dialogo
        .getByRole('button', { name: 'Guardar en borrador' })
        .click();
      await expect(
        admin.getByRole('status').filter({ hasText: 'Borrador guardado' }),
      ).toBeVisible();
      await expect(dialogo).toHaveCount(0);
      await expect(previa.locator('#hojaSel option')).toHaveCount(19);
    };
    await previa.locator('.sheet[data-h="0"] .blk[data-b="0"]').click();
    await previa.getByRole('button', { name: 'Editar texto' }).click();
    const texto = dialogo.getByLabel('Texto del bloque');
    await texto.fill((await texto.inputValue()) + ' ');
    await guardar();
    await previa.getByRole('button', { name: 'Editar tarjeta' }).click();
    await dialogo.getByLabel('Anverso').fill('Tarjeta corregida');
    await guardar();
    await expect(previa.locator('#ab-c .front')).toContainText(
      'Tarjeta corregida',
    );
    await previa.locator('.acc[data-k="d"] .ah').click();
    await previa.getByRole('button', { name: 'Editar dato' }).first().click();
    await dialogo.getByLabel('Valor correcto').fill('Grupo I revisado');
    await guardar();
    await previa
      .getByRole('button', { name: 'Subrayados', exact: true })
      .click();
    await dialogo.getByRole('button').filter({ hasText: '1.' }).first().click();
    await dialogo.getByLabel('Dificultad').selectOption({ index: 0 });
    // Si ya era fácil, el cambio explícito de dificultad sigue siendo válido.
    await dialogo.getByLabel('Dificultad').selectOption({ index: 1 });
    await guardar();
    await previa.getByRole('button', { name: 'Editar pregunta' }).click();
    await dialogo
      .getByLabel('Explicación')
      .fill('Solución editorial actualizada');
    await dialogo
      .getByLabel('Fragmento 1')
      .fill('la Diputación Provincial de Alicante');
    await dialogo
      .getByRole('button', { name: 'Seleccionar en hoja' })
      .first()
      .click();
    await expect(dialogo).toHaveCount(0);
    const primerBloque = previa.locator('.sheet[data-h="0"] .blk[data-b="0"]');
    await primerBloque.scrollIntoViewIfNeeded();
    await primerBloque.evaluate((el) => {
      const selection = window.getSelection()!;
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await previa
      .getByRole('button', { name: 'Usar selección', exact: true })
      .click();
    await expect(dialogo.getByLabel('Fragmento 1')).toHaveValue(
      borrador.hojas[0].bloques[0][1],
    );
    // Restablecer el fragmento literal de la pregunta para conservar semántica.
    await dialogo
      .getByLabel('Fragmento 1')
      .fill('la Diputación Provincial de Alicante');
    await dialogo
      .getByLabel('Bloque de referencia')
      .first()
      .selectOption({ index: 0 });
    await dialogo.getByLabel('Respuesta correcta').selectOption({ index: 2 });
    await guardar();
    expect(publicado.hojas[0].test[0].exp).toBe(fuente.hojas[0].test[0].exp);
    const carpeta = process.env['ESTUDIO_QA_EDITOR_CAPTURAS'];
    if (carpeta) await admin.screenshot({ path: carpeta + '/editor-1180.png' });
    await modo.click();
    await expect(previa.locator('#hojaSel option')).toHaveCount(19);
    await expect(previa.locator('.editorial-btn')).toHaveCount(0);
    await previa.locator('#hojaSel').selectOption('1');
    await expect(previa.locator('#hojaSel')).toHaveValue('1');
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
    // Vista privada: no ha guardado progreso en la cuenta del administrador.
    expect(peticionesPrivadas).toEqual([]);
    await alumno.reload();
    await expect(lector.locator('#ab-t .fb')).toContainText(
      fuente.hojas[0].test[0].exp,
    );
    await admin.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(previa.locator('html')).toHaveClass(/r12-editorial/);
    await admin.setViewportSize({ width: 820, height: 1180 });
    await geometria(820, 1180);
    await previa.locator('#hojaSel').selectOption('1');
    await admin.getByLabel('Tipo de material').selectOption('cards');
    await admin.getByRole('button', { name: 'Añadir', exact: true }).click();
    await dialogo
      .getByLabel('Anverso')
      .fill('Nueva tarjeta de la segunda hoja');
    await dialogo.getByLabel('Reverso').fill('Respuesta de prueba');
    await guardar();
    expect(borrador.hojas[1].cards.at(-1).f).toBe(
      'Nueva tarjeta de la segunda hoja',
    );
    await expect(previa.locator('#hojaSel')).toHaveValue('1');
    if (carpeta) await admin.screenshot({ path: carpeta + '/editor-820.png' });
    await previa.locator('#hojaSel').selectOption('0');

    await admin.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(
      admin.getByRole('status').filter({ hasText: 'Cambios publicados' }),
    ).toBeVisible();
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
    await admin.setViewportSize({ width: 1180, height: 820 });
    await previa.locator('#hojaSel').selectOption('0');
    await previa.getByRole('button', { name: 'Editar pregunta' }).click();
    await dialogo.getByLabel('Explicación').fill('Trabajo sin sobrescribir');
    revision = 'revision-concurrente';
    await dialogo.getByRole('button', { name: 'Guardar en borrador' }).click();
    await expect(admin.getByRole('alert')).toContainText('Otra persona');
    await expect(dialogo.getByLabel('Explicación')).toHaveValue(
      'Trabajo sin sobrescribir',
    );
    await expect(
      admin.getByRole('button', { name: 'Publicar', exact: true }),
    ).toBeDisabled();
    await dialogo.getByRole('button', { name: 'Ver copia local' }).click();
    await expect(dialogo.getByLabel('Copia local del documento')).toHaveValue(
      /Trabajo sin sobrescribir/,
    );
    admin.once('dialog', (d) => d.accept());
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    await admin.getByRole('link', { name: 'Volver a Documentación' }).click();
    await expect(admin).toHaveURL(/\/app\/documentacion(?:\?|$)/);
    await expect(
      admin.locator('app-layout .lateral-bar').first(),
    ).toBeVisible();
    expect(peticionesPrivadas).toEqual([]);
  } finally {
    await adminContext.close();
    await alumnoContext.close();
  }
});
