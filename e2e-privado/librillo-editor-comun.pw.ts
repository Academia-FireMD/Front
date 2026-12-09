import { salidaCampus } from './librillo-salida.fixture';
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
  const { page, id, tema } = await preparar(context, { admin: true });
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
      /\/(preguntas|flashcards)\b/.test(new URL(r.url()).pathname) &&
      !(
        r.method() === 'POST' &&
        ['\/preguntas', '\/flashcards'].includes(new URL(r.url()).pathname) &&
        r.postDataJSON()?.where
      )
    )
      ajenas.push(new URL(r.url()).pathname);
  });
  await page.route(
    '**/documentos/' + id + '/librillo/gestion**',
    async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (req.method() !== 'GET') {
        const body = req.postDataJSON();
        if (conflicto || body.revision !== token)
          return route.fulfill({ status: 409, json: {} });
        if (path.endsWith('/publicar')) {
          publicada = borrador!;
          borrador = null;
        } else {
          borrador = structuredClone(borrador ?? publicada);
          for (const op of body.operaciones) {
            const actual = borrador.items.find((i) => i.id === op.id);
            const siguienteItem = {
              ...actual,
              id: op.id ?? 'item-' + siguiente++,
              tipo: op.tipo,
              origen: 'documental',
              claveEvaluacion: actual?.claveEvaluacion ?? 'eval-' + siguiente,
              contenido: op.contenido,
              anclas: op.anclas,
            };
            borrador.items = [
              ...borrador.items.filter((i) => i.id !== op.id),
              siguienteItem,
            ];
          }
        }
        token = 'rev-' + siguiente++;
      }
      return route.fulfill({
        json: {
          documentoId: id,
          titulo: 'Documento sintético',
          formato: 'pdf',
          paginas: 2,
          revision: token,
          revisionContenido: revision,
          material: borrador ?? publicada,
          publicado: !borrador,
        },
      });
    },
  );
  await page.route('**' + prefijo + '**', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      accion = u.pathname.slice(prefijo.length);
    operaciones.push(accion || 'metadata');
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
  let ref: any = {
    id: 12,
    revision,
    pagina: 1,
    tipo: 'PREGUNTA',
    estado: 'borrador',
    texto: 'Vínculo sintético independiente',
    preguntaId: 25,
    rectangulos: [{ x: 0.1, y: 0.1, ancho: 0.2, alto: 0.05 }],
    color: '#ffd646',
  };
  await page.route('**/documentos/' + id + '/librillo/pdf/**', (r) => {
    const req = r.request();
    if (
      req.method() === 'POST' &&
      new URL(req.url()).pathname.endsWith('/editor')
    ) {
      const body = req.postDataJSON();
      expect(body.id).toBe(12);
      ref = { ...ref, ...body };
      return r.fulfill({ json: ref });
    }
    return r.fulfill({ json: { referencias: [ref], revision, paginas: 2 } });
  });
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/app/documentacion/librillo/editor/' + id);
  await expect(page).toHaveURL(/librillo\/editor\//);
  const frame = visor(page);
  await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(
    page.getByRole('button', { name: 'Añadir', exact: true }),
  ).toBeEnabled();
  await frame.locator('#thmBtn').click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'dark',
  );
  await frame.locator('.pdf-run').first().selectText();
  await expect(
    frame.getByRole('button', { name: 'Usar selección' }),
  ).toBeVisible();
  await frame.getByRole('button', { name: 'Usar selección' }).click();
  await expect(page.getByText(/Página 1/)).toBeVisible();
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
  await expect(frame.locator('.pdf-raster').first()).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await frame.locator('#thmBtn').click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-campus-theme',
    'light',
  );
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
  await page.getByRole('button', { name: 'Vínculos existentes' }).click();
  await expect(
    page.getByRole('region', { name: 'Vínculos existentes' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/librillo\/editor\//);
  const panel = page.getByRole('region', { name: 'Vínculos existentes' });
  await expect(
    panel.getByText('Vínculo sintético independiente', { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await panel
    .getByRole('button', { name: /Pregunta.*Vínculo sintético independiente/ })
    .click();
  await expect(panel.getByLabel('Texto de la referencia')).toHaveValue(
    'Vínculo sintético independiente',
  );
  await panel
    .getByLabel('Texto de la referencia')
    .fill('Vínculo actualizado independiente');
  await panel.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(
    panel.getByText('Referencia publicada.', { exact: true }),
  ).toBeVisible();
  expect(ref.estado).toBe('publicada');
  expect(publicada.items).toHaveLength(1);
  await page.screenshot({ path: join(carpeta, 'vinculos-existentes.png') });
  await page.getByRole('button', { name: 'Volver al material' }).click();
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

test('editor textual unificado: material importado pendiente, reanclaje, CAS y aprobación explícita', async ({
  context,
}) => {
  const { page, id } = await preparar(context, {
    admin: true,
    r12: true,
    sinPdf: true,
    editor: true,
  });
  const base = '**/documentos/' + id + '/librillo/gestion';
  const revContenido = 'revision-sintetica-r12';
  let rev = 'agregado-1';
  const item: any = {
    id: 'importado',
    origen: 'r12',
    claveEvaluacion: 'clave-original',
    tipo: 'cards',
    contenido: {
      f: 'Anverso importado',
      b: 'Reverso importado',
      d: 2,
      metadataQA: { historico: [1, 2] },
    },
    anclas: [
      { formato: 'r12', hoja: 1, ev: ['Referencia anterior sin coincidencia'] },
    ],
    pendiente: true,
  };
  const antes = structuredClone(item);
  let aprobada = false;
  let ops: any[] = [];
  await page.route(base + '**', async (r) => {
    const req = r.request(),
      path = new URL(req.url()).pathname;
    if (path.endsWith('/texto'))
      return r.fulfill({
        json: {
          documentoId: id,
          formato: 'r12',
          revisionContenido: revContenido,
          pagina: 1,
          paginas: 2,
          total: 1,
          sinTexto: false,
          segmentos: [
            {
              id: 'segmento',
              texto: 'Texto R12 sintético 1',
              bloque: 0,
            },
          ],
        },
      });
    if (path.includes('/aprobaciones/')) {
      if (req.method() === 'POST') {
        expect(req.postDataJSON()).toEqual({ revision: rev });
        aprobada = true;
      }
      return r.fulfill({
        json: {
          documentoId: id,
          titulo: 'Documento sin archivo',
          revision: rev,
          expiresAt: new Date(Date.now() + 600000).toISOString(),
          estado: aprobada ? 'APROBADA' : 'PENDIENTE',
          resumen: {
            items: [{ id: item.id, antes, despues: item }],
            marcas: [],
          },
        },
      });
    }
    if (req.method() === 'PUT') {
      const body = req.postDataJSON();
      expect(body.revision).toBe(rev);
      ops = body.operaciones;
      expect(ops[0].contenido.metadataQA).toBeUndefined();
      Object.assign(item, {
        ...ops[0],
        contenido: { ...item.contenido, ...ops[0].contenido },
        pendiente: false,
      });
      rev = 'agregado-2';
    }
    return r.fulfill({
      json: {
        documentoId: id,
        titulo: 'Documento sin archivo',
        formato: 'r12',
        paginas: 2,
        revisionContenido: revContenido,
        revision: rev,
        publicado: false,
        material: { items: [item], marcas: [] },
      },
    });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/documentacion/librillo/editor-r12/' + id + '?temaId=4');
  await expect(page).toHaveURL(/librillo\/editor\/.*temaId=4/);
  const frame = visor(page);
  await expect(salidaCampus(frame)).toBeVisible();
  await expect(salidaCampus(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Material · 1 pendientes' }).click();
  await expect(page.getByText(/Pendiente de anclar/)).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Editar' })
    .click();
  await expect(page.getByLabel('Anverso')).toHaveValue('Anverso importado');
  await page.getByRole('button', { name: 'Seleccionar referencia' }).click();
  await expect(frame.getByText('Texto R12 sintético 1')).toBeVisible();
  await frame.locator('.blk').first().selectText();
  await frame.getByRole('button', { name: 'Usar selección' }).click();
  await expect(
    page.getByText(/Hoja 1.*Texto R12 sintético 1/).last(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(
    page
      .getByRole('dialog')
      .filter({ has: page.getByRole('button', { name: 'Guardar borrador' }) }),
  ).toBeHidden();
  expect(ops[0]).toMatchObject({
    op: 'editar',
    id: 'importado',
    anclas: [
      {
        formato: 'r12',
        hoja: 1,
        ev: [['Texto R12 sintético 1', 0, false]],
      },
    ],
  });
  const carpeta =
    process.env['ESTUDIO_QA_CAPTURAS'] ?? test.info().outputPath('capturas');
  mkdirSync(carpeta, { recursive: true });
  await expect(frame.getByText('Texto R12 sintético 1')).toBeVisible();
  for (const [width, height] of [
    [390, 844],
    [1180, 820],
    [820, 1180],
  ]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: join(carpeta, 'editor-textual-' + width + '.png'),
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    '/app/documentacion/librillo/aprobacion/' + id + '/solicitud-1',
  );
  await expect(
    page.getByRole('button', { name: 'Aprobar revisión' }),
  ).toBeDisabled();
  expect(aprobada).toBe(false);
  await page.getByRole('checkbox').check();
  await expect(page.getByText('Anverso importado').last()).toBeVisible();
  await expect(page.locator('pre')).toHaveCount(0);
  for (const [theme, width, height] of [
    ['dark', 1440, 900],
    ['dark', 1180, 820],
    ['dark', 820, 1180],
    ['dark', 390, 844],
    ['light', 1180, 820],
    ['light', 820, 1180],
    ['light', 390, 844],
  ] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width, height });
    await expect(
      page.getByRole('heading', { name: 'Revisar publicación del Librillo' }),
    ).toBeInViewport();
    await expect(page.getByText('Anverso importado').last()).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({
      path: join(
        carpeta,
        'aprobacion-' +
          (theme === 'dark' ? 'oscuro' : 'claro') +
          '-' +
          width +
          '.png',
      ),
      animations: 'disabled',
    });
  }
  await page.getByRole('button', { name: 'Aprobar revisión' }).click();
  await expect(page.getByText(/Revisión aprobada/)).toBeVisible();
  expect(aprobada).toBe(true);
});
