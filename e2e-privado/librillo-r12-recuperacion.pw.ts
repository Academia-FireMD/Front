import { expect, test, type Page } from '@playwright/test';
import { servidorEstudio, visor } from './estudio.fixture';

const scope = '1:0:librillo:704:';

function marcaPendiente(page: Page) {
  return page.evaluate(
    (key) =>
      new Promise<unknown>((resolve, reject) => {
        const request = indexedDB.open('tf-estudio');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const get = request.result
            .transaction('borradores')
            .objectStore('borradores')
            .get(key);
          get.onsuccess = () => {
            resolve(get.result);
            request.result.close();
          };
          get.onerror = () => reject(get.error);
        };
      }),
    scope + 'r12:pendiente',
  );
}

function archivoRecuperaciones(page: Page) {
  return page.evaluate(
    (scope) =>
      new Promise<unknown>((resolve, reject) => {
        const request = indexedDB.open('tf-estudio');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const get = request.result
            .transaction('borradores')
            .objectStore('borradores')
            .getAll(
              IDBKeyRange.bound(
                scope + 'recuperacion:',
                scope + 'recuperacion:\uffff',
              ),
            );
          get.onsuccess = () => {
            resolve(
              get.result.map(({ revision, pendiente, datos }) => ({
                revision,
                pendiente,
                contenido: datos['r12:contenido'],
              })),
            );
            request.result.close();
          };
          get.onerror = () => reject(get.error);
        };
      }),
    scope,
  );
}

for (const preferencias of [false, true]) {
  test(`R12 no reclama recuperar el perfil sincronizado durante su hidratación${preferencias ? ' con preferencias compartidas' : ''}`, async ({
    context,
  }) => {
    const backend = servidorEstudio();
    backend.opciones.dinamica = 'R12';
    backend.opciones.contenidoRevision = 'revision-anterior';
    const page = await backend.preparar(context);
    await page.goto(
      `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
    );
    const frame = visor(page);
    await expect(frame.locator('#hojaSel option')).toHaveCount(19);
    await frame.locator('#ab-t [data-act="ans"]').first().click();
    await expect
      .poll(
        () =>
          Object.keys(
            JSON.parse(backend.cuenta(1).partes.get('prog')?.j ?? '{}').ans ??
              {},
          ).length,
        { timeout: 15000 },
      )
      .toBe(1);
    await expect.poll(() => marcaPendiente(page), { timeout: 15000 }).toBe('0');

    if (preferencias) {
      await page.evaluate(
        () =>
          new Promise<void>((resolve, reject) => {
            const request = indexedDB.open('tf-estudio');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const tx = request.result.transaction('borradores', 'readwrite');
              tx.oncomplete = () => {
                request.result.close();
                resolve();
              };
              tx.onabort = () => reject(tx.error);
              tx.objectStore('borradores').put(
                JSON.stringify({ d: '2027-01-15', at: Date.now() }),
                '1:0:r12:global:exam',
              );
              tx.objectStore('borradores').put(
                JSON.stringify({
                  alias: 'alumno.qa',
                  comp: [],
                  at: Date.now(),
                }),
                '1:0:r12:global:soc',
              );
            };
          }),
      );
    }

    let hidratando = false;
    let liberar!: () => void;
    const pausa = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    await page.route(
      `**/documentos/${backend.DOC}/librillo/indice**`,
      async (route) => {
        if (hidratando) {
          await route.fallback();
          return;
        }
        hidratando = true;
        await pausa;
        await route.abort().catch(() => {});
      },
    );
    try {
      await page.reload();
      await expect(frame.locator('#ab-t .fb')).toBeVisible();
      await expect.poll(() => hidratando).toBe(true);
      await expect.poll(() => marcaPendiente(page)).toBe('0');
      backend.opciones.contenidoRevision = 'revision-nueva';
      await page.reload();
      await expect(frame.locator('#hojaSel option')).toHaveCount(19);
      await expect(
        page.getByRole('button', { name: 'Recuperar trabajo anterior' }),
      ).toHaveCount(0);
      const archivo = await archivoRecuperaciones(page);
      expect(archivo).toContainEqual({
        revision: 'revision-anterior',
        pendiente: false,
        contenido: 'revision-anterior',
      });
    } finally {
      liberar();
    }
  });
}

test('un índice compacto sin borrador no crea una recuperación pendiente', async ({
  context,
}) => {
  const backend = servidorEstudio();
  backend.opciones.dinamica = 'R12';
  backend.opciones.contenidoRevision = 'revision-nueva';
  const page = await backend.preparar(context);
  await page.goto('/app/librillos?vista=documentos');
  await page.evaluate(
    (scope) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('tf-estudio', 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore('borradores');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const tx = request.result.transaction('borradores', 'readwrite');
          tx.oncomplete = () => {
            request.result.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
          const almacen = tx.objectStore('borradores');
          almacen.put('revision-anterior', scope + 'r12:contenido');
          almacen.put(
            JSON.stringify({
              revision: 'revision-anterior',
              marca: null,
              datos: { hoja: 1, hojas: 19, contestadas: 0, preguntas: 219 },
            }),
            scope + 'r12:resumen',
          );
          almacen.put('1', scope + 'r12:pendiente');
        };
      }),
    scope,
  );
  await page.goto(
    `/app/documentacion/alumno/librillo/${backend.DOC}?tema=${backend.TEMA}`,
  );
  await expect(visor(page).locator('#hojaSel option')).toHaveCount(19);
  await expect(
    page.getByRole('button', { name: 'Recuperar trabajo anterior' }),
  ).toHaveCount(0);
  expect(await archivoRecuperaciones(page)).toContainEqual({
    revision: 'revision-anterior',
    pendiente: false,
    contenido: 'revision-anterior',
  });
});
