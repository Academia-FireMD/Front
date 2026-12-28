import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type BrowserContext } from '@playwright/test';
import { servidorEstudio } from './estudio.fixture';
import { documentoPdf } from './documento-pdf.fixture';

export const revision = 'a'.repeat(64);
export const revisionR12 = 'revision-sintetica-r12';
export const capacidades = {
  practica: true,
  cuaderno: true,
  retos: false,
  editor: true,
};
const paginas = 2;
export const item = {
  id: 'item-prueba',
  claveEvaluacion: 'eval-prueba',
  tipo: 'test',
  contenido: {
    q: 'Pregunta sintética',
    o: ['Una', 'Otra'],
    ok: 0,
    d: 1,
    x: 'Explicación sintética',
  },
  anclas: [
    {
      formato: 'pdf',
      revision,
      pagina: 1,
      rectangulos: [{ x: 0.08, y: 0.08, ancho: 0.28, alto: 0.035 }],
      texto: 'Documento de prueba',
    },
  ],
};

export function html(formato: 'pdf' | 'r12', previa: boolean) {
  const raiz = process.env['ESTUDIO_QA_MOTOR'];
  if (!raiz)
    throw Error(
      'Indica ESTUDIO_QA_MOTOR con el directorio de assets Server (r12-lector.html y r12-anclas.js).',
    );
  const pdf = formato === 'pdf';
  const material = { items: pdf ? [item] : [], marcas: [] };
  const documento = {
    id: 'qa-doc',
    tema: 'Tema sintético',
    titulo: 'Documento sintético',
    codigo: 'QA',
    rev: '1',
    fuente: 'Fixture QA',
    hojas: Array.from({ length: paginas }, (_, i) => ({
      tit: 'Hoja ' + (i + 1),
      rango: String(i + 1),
      bloques: pdf ? [] : [['p', 'Texto R12 sintético ' + (i + 1)]],
      test: [],
      cards: [],
      datos: [],
      sub: [],
    })),
  };
  const datos = pdf
    ? 'window.TF_PDF=' +
      JSON.stringify({ revision, paginas, material, referencias: [] }) +
      ';'
    : 'window.TF_MATERIAL=' + JSON.stringify(material) + ';';
  return readFileSync(join(raiz, 'r12-lector.html'), 'utf8')
    .replace(
      '<!--TF_R12_META-->',
      '<meta name="tf-librillo-contenido" content="' +
        (pdf ? revision : revisionR12) +
        '">',
    )
    .replace('/* TF_R12_ANCLAS */', () =>
      readFileSync(join(raiz, 'r12-anclas.js'), 'utf8'),
    )
    .replace(
      '<!--TF_R12_DOCUMENTO-->',
      () =>
        '<script>window.TF_R12_PREVIEW=' +
        previa +
        ';' +
        datos +
        'window.TF_BOOT(' +
        JSON.stringify(documento) +
        ',' +
        JSON.stringify(
          documento.hojas.map(() => ({ test: [], cards: [], datos: [] })),
        ) +
        ');</script>',
    );
}

export async function preparar(
  context: BrowserContext,
  opciones: {
    escaneo?: boolean;
    admin?: boolean;
    r12?: boolean;
    sinPdf?: boolean;
    editor?: boolean;
    error?: number;
  } = {},
) {
  const backend = servidorEstudio();
  const page = await backend.preparar(
    context,
    1,
    opciones.admin ? 'ADMIN' : 'ALUMNO',
  );
  const id = backend.DOC + 99;
  const base = '/documentos/' + id;
  const prefijo = base + '/librillo/estudio';
  const tema = { id: backend.TEMA, numero: 4, descripcion: 'Tema sintético' };
  const documento = {
    id,
    temaId: tema.id,
    identificador: 'Documento sintético',
    fileName: opciones.sinPdf ? null : 'sintetico.pdf',
    isDownloadable: !opciones.sinPdf,
    ...(opciones.r12
      ? { librillo: { edicion: 'R12', titulo: 'Documento sintético' } }
      : {}),
  };
  const arbol = [
    { id: 16, nombre: 'QA', temas: [{ ...tema, documentos: [documento] }] },
  ];
  const operaciones: string[] = [];
  const descargas: string[] = [];
  let partes: Record<string, { at: number; j: string }> = {};
  await page.route('**/api/app-config/modulos', (route) =>
    route.fulfill({
      json: {
        DOCUMENTACION: true,
        LIBRILLOS: true,
        LIBRILLO_PDF_INTERACTIVO: true,
        TEST: true,
        FLASHCARDS: true,
      },
    }),
  );
  await page.route('**/tema/get-temas', (route) =>
    route.fulfill({ json: [tema] }),
  );
  await page.route('**/documentos/tree*', (route) =>
    route.fulfill({ json: arbol }),
  );
  await page.route('**/documentos/administracion', (route) =>
    route.fulfill({
      json: {
        data: [{ ...documento, tema, url: 'qa.pdf' }],
        pagination: { count: 1 },
      },
    }),
  );
  await page.route('**' + base + '/ack', (route) =>
    route.fulfill({ json: {} }),
  );
  await page.route('**' + base + '/previa*', (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/previa-pdf')) {
      descargas.push('admin:' + route.request().method());
      return route.fulfill({
        contentType: 'application/pdf',
        headers: {
          'X-Librillo-Revision': revision,
          'Access-Control-Expose-Headers': 'X-Librillo-Revision',
        },
        body: documentoPdf(opciones.escaneo),
      });
    }
    return route.fulfill({ json: arbol });
  });
  await page.route('**' + base + '/download', (route) => {
    descargas.push('alumno:' + route.request().method());
    return route.fulfill({
      contentType: 'application/pdf',
      headers: {
        'X-Librillo-Revision': revision,
        'Access-Control-Expose-Headers': 'X-Librillo-Revision',
      },
      body: documentoPdf(opciones.escaneo),
    });
  });
  await page.route('**' + base + '/librillo', (route) =>
    route.fulfill(
      opciones.r12
        ? {
            json: {
              documentoId: id,
              edicion: 'R12',
              titulo: 'Documento sintético',
            },
          }
        : { status: 404, json: {} },
    ),
  );
  await page.route('**' + prefijo + '**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const accion = u.pathname.slice(prefijo.length);
    const formato = u.searchParams.get('formato') as 'pdf' | 'r12';
    const rev = formato === 'pdf' ? revision : revisionR12;
    operaciones.push(accion || 'metadata');
    expect(['pdf', 'r12']).toContain(formato);
    if (formato === 'pdf' || accion)
      expect(u.searchParams.get('revision')).toBe(rev);
    if (opciones.admin && !opciones.editor)
      expect(u.searchParams.get('vista')).toBe('publicada');
    if (!accion)
      return route.fulfill(
        opciones.error
          ? {
              status: opciones.error,
              json: {
                message:
                  opciones.error === 404 ? 'Cannot GET ' + prefijo : 'Denegado',
              },
            }
          : {
              json: {
                versionMotor: 2,
                formato,
                revisionContenido: rev,
                titulo: 'Documento sintético',
                paginas: formato === 'pdf' ? paginas : undefined,
                material: { items: [item], marcas: [] },
                referencias: [],
                capacidades,
              },
            },
      );
    if (accion === '/app')
      return route.fulfill({
        contentType: 'text/html',
        body: html(formato, !!opciones.admin),
      });
    if (accion === '/cuaderno')
      return route.fulfill({
        json: {
          revision,
          generacion: 0,
          partes: [
            {
              pagina: 1,
              version: 1,
              valor: {
                nota: 'Nota antigua sintética',
                subrayados: [],
                trazos: [],
                aparte: [],
              },
            },
          ],
        },
      });
    if (accion === '/indice')
      return route.fulfill({
        json: {
          borrado: 0,
          partes: Object.fromEntries(
            Object.entries(partes).map(([k, v]) => [k, v.at]),
          ),
        },
      });
    if (accion === '/leer')
      return route.fulfill({
        json: {
          partes: Object.fromEntries(
            Object.entries(partes).filter(([k]) =>
              req.postDataJSON().nombres.includes(k),
            ),
          ),
        },
      });
    if (accion === '/guardar') {
      const datos = req.postDataJSON().partes ?? {};
      for (const [k, v] of Object.entries(datos) as [
        string,
        { at: number; j: string },
      ][])
        partes[k] = v;
      return route.fulfill({
        json: {
          borrado: 0,
          partes: Object.fromEntries(
            Object.entries(datos).map(([k, v]: [string, any]) => [
              k,
              { ok: true, at: v.at },
            ]),
          ),
        },
      });
    }
    return route.fulfill({ status: 400, json: {} });
  });
  return { page, id, tema, operaciones, descargas, partes };
}
