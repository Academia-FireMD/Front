import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  preparar,
  html,
  revision,
  capacidades,
} from './librillo-comun.fixture';
import { visor } from './estudio.fixture';

test('editor PDF común: contexto, dictado, borrador aislado, publicación y conflicto', async ({
  context,
}) => {
  await context.addInitScript(() => {
    class ReconocimientoSintetico {
      lang = '';
      continuous = false;
      interimResults = false;
      onstart?: () => void;
      onend?: () => void;
      onresult?: (e: unknown) => void;
      start() {
        setTimeout(() => {
          this.onstart?.();
          this.onresult?.({
            resultIndex: 0,
            results: [
              { 0: { transcript: 'Enunciado dictado de QA' }, isFinal: true },
            ],
          });
        }, 25);
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition =
      ReconocimientoSintetico;
  });
  const { page, id } = await preparar(context, { admin: true });
  const prefijo = '/documentos/' + id + '/librillo/estudio';
  let publicada: { items: any[]; marcas: any[] } = { items: [], marcas: [] };
  let borrador: typeof publicada | null = null;
  let token = '0',
    siguiente = 1,
    conflicto = false;
  const operaciones: string[] = [];
  const ajenas: string[] = [];
  page.on('request', (r) => {
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method()) &&
      /\/(preguntas|flashcards)\b/.test(new URL(r.url()).pathname)
    )
      ajenas.push(new URL(r.url()).pathname);
  });
  await page.route('**' + prefijo + '**', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      accion = u.pathname.slice(prefijo.length);
    operaciones.push(accion || 'metadata');
    if (accion === '/editor') {
      if (req.method() === 'PUT') {
        const body = req.postDataJSON();
        if (conflicto || body.revision !== token)
          return route.fulfill({
            status: 409,
            json: { error: 'librillo_revision_editorial' },
          });
        const copia = {
          items: body.material.items.map((i: any) => ({
            ...i,
            id: i.id ?? 'item-' + siguiente++,
            claveEvaluacion: i.claveEvaluacion ?? 'eval-' + siguiente,
          })),
          marcas: body.material.marcas,
        };
        token = 'rev-' + siguiente++;
        if (body.accion === 'publicar') {
          publicada = copia;
          borrador = null;
        } else borrador = copia;
      }
      return route.fulfill({
        json: {
          revision: token,
          revisionContenido: revision,
          material: borrador ?? publicada,
          publicado: !borrador,
        },
      });
    }
    const material =
      u.searchParams.get('vista') === 'borrador'
        ? (borrador ?? publicada)
        : publicada;
    if (!accion)
      return route.fulfill({
        json: {
          versionMotor: 2,
          formato: 'pdf',
          revisionPdf: revision,
          revisionContenido: revision,
          titulo: 'Documento sintético',
          paginas: 2,
          material,
          referencias: [],
          capacidades,
        },
      });
    if (accion === '/app') {
      const fuente = html('pdf', true).replace(
        /window\.TF_PDF=.*?;window\.TF_BOOT/s,
        () =>
          'window.TF_PDF=' +
          JSON.stringify({ revision, paginas: 2, material, referencias: [] }) +
          ';window.TF_BOOT',
      );
      return route.fulfill({ contentType: 'text/html', body: fuente });
    }
    return route.fulfill({ status: 403, json: {} });
  });
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/app/documentacion/librillo/editor/' + id);
  await expect(page).toHaveURL(/editor-comun/);
  const frame = visor(page);
  await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(
    page.getByRole('button', { name: 'Añadir', exact: true }),
  ).toBeEnabled();
  await frame.locator('.pdf-run').first().selectText();
  await expect(
    frame.getByRole('button', { name: 'Usar selección' }),
  ).toBeVisible();
  await frame.getByRole('button', { name: 'Usar selección' }).click();
  await expect(page.getByText(/PDF · Página 1/)).toBeVisible();
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  const dialog = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('button', { name: 'Guardar borrador' }) });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Dictar', exact: true }).click();
  await page
    .locator('dialog.librillo-capacidad')
    .getByRole('button', { name: 'Iniciar dictado en español', exact: true })
    .click();
  await expect(dialog.getByLabel('Enunciado', { exact: true })).toHaveValue(
    'Enunciado dictado de QA',
  );
  await dialog.getByRole('button', { name: 'Parar dictado' }).click();
  for (const [i, t] of ['Primera', 'Segunda', 'Tercera', 'Cuarta'].entries())
    await dialog
      .getByLabel('Opción ' + String.fromCharCode(65 + i), { exact: true })
      .fill(t);
  await dialog.getByLabel('Opción B correcta', { exact: true }).check();
  await dialog
    .getByLabel('Explicación', { exact: true })
    .fill('Explicación de prueba');
  const carpeta =
    process.env['ESTUDIO_QA_CAPTURAS'] ?? test.info().outputPath('capturas');
  mkdirSync(carpeta, { recursive: true });
  await page.screenshot({
    path: join(carpeta, 'editor-comun-tablet-horizontal.png'),
  });
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.screenshot({
    path: join(carpeta, 'editor-comun-tablet-vertical.png'),
  });
  await dialog.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(dialog).toBeHidden();
  expect(borrador!.items[0].contenido.ok).toBe(1);
  expect(borrador!.items[0].anclas[0]).toMatchObject({
    formato: 'pdf',
    pagina: 1,
    revision,
  });
  expect(publicada.items).toHaveLength(0);
  await page.getByRole('button', { name: 'Vista alumno', exact: true }).click();
  await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(
    frame.getByText('Enunciado dictado de QA', { exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Publicar', exact: true }),
  ).toBeDisabled();
  expect(publicada.items).toHaveLength(1);
  await page.getByRole('button', { name: 'Material', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Material del documento' })
    .getByRole('button', { name: 'Editar', exact: true })
    .click();
  await dialog
    .getByLabel('Enunciado', { exact: true })
    .fill('Cambio en conflicto de QA');
  conflicto = true;
  await dialog.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(
    dialog.getByText(/Otra sesión o una revisión nueva/),
  ).toBeVisible();
  await expect(dialog.getByLabel('Enunciado', { exact: true })).toHaveValue(
    'Cambio en conflicto de QA',
  );
  expect(publicada.items[0].contenido.q).toBe('Enunciado dictado de QA');
  expect(
    operaciones.filter((x) =>
      ['/indice', '/leer', '/guardar', '/cuaderno', '/retos'].includes(x),
    ),
  ).toEqual([]);
  expect(ajenas).toEqual([]);
});
