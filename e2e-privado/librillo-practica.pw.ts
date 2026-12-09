import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { documentoPdf } from './documento-pdf.fixture';
import { servidorEstudio } from './estudio.fixture';
import {
  cambiarApariencia,
  capturarApariencia,
} from './estudio-apariencia.fixture';

const intentoId = 402;
const pregunta = {
  id: 18,
  identificador: 'QA-R07',
  descripcion: 'Pregunta de prueba sobre el temario',
  respuestas: ['Primera opción', 'Segunda opción'],
};

async function abrir(
  context: BrowserContext,
  pageSize: { width: number; height: number },
  conTarjetas = false,
) {
  const backend = servidorEstudio();
  const page = await backend.preparar(context);
  await page.setViewportSize(pageSize);
  const tema = {
    id: backend.TEMA,
    numero: 4,
    descripcion: 'Estatutos de prueba',
  };
  const sinPdf = {
    id: backend.TEMA + 1,
    numero: 5,
    descripcion: 'Tema sin PDF',
  };
  const progreso = {
    preguntas: { total: 1, vistas: 0, acertadas: 0 },
    tarjetas: { total: conTarjetas ? 3 : 0, vistas: 0, dominadas: 0 },
  };
  const origenLibrillo = {
    temaId: tema.id,
    modo: 'simulacro',
    alcance: 'tema',
  };
  const respuesta = {
    id: 91,
    preguntaId: pregunta.id,
    indicePregunta: 0,
    respuestaDada: 0,
    estado: 'RESPONDIDA',
  };
  let contestada = false;
  let finalizada = false;
  let endsAt: string | undefined;
  let duration: number | undefined;
  const sesiones = {
    inicios: 0,
    cargas: 0,
    finalizaciones: 0,
    descargasPdf: 0,
  };
  await page.route('**/api/app-config/modulos', (route) =>
    route.fulfill({
      json: {
        DOCUMENTACION: true,
        TEST: true,
        FLASHCARDS: true,
        LIBRILLOS: true,
        LIBRILLO_PDF_INTERACTIVO: true,
      },
    }),
  );
  await page.route('**/tema/get-temas', (route) =>
    route.fulfill({ json: [tema, sinPdf] }),
  );
  const revision = 'a'.repeat(64);
  const referencia = { id: 63, pagina: 2, preguntaId: pregunta.id };
  await page.route('**/documentos/' + backend.DOC + '/download', (route) => {
    sesiones.descargasPdf++;
    return route.fulfill({
      contentType: 'application/pdf',
      headers: {
        'X-Librillo-Revision': revision,
        'Access-Control-Expose-Headers': 'X-Librillo-Revision',
      },
      body: documentoPdf(),
    });
  });
  await page.route(
    '**/documentos/' + backend.DOC + '/librillo/pdf?revision=*',
    (route) =>
      route.fulfill({
        json: {
          revision,
          paginas: 2,
          generacion: 0,
          referencias: [
            {
              ...referencia,
              revision,
              tipo: 'PREGUNTA',
              estado: 'publicada',
              rectangulos: [{ x: 0.075, y: 0.09, ancho: 0.45, alto: 0.035 }],
            },
          ],
          partes: [
            {
              pagina: 1,
              version: 1,
              valor: {
                nota: 'Nota de la primera hoja',
                subrayados: [
                  {
                    id: 'marca-qa',
                    fragmento: 'Fragmento de estudio',
                    color: '#ffd646',
                    rectangulos: [
                      { x: 0.075, y: 0.09, ancho: 0.45, alto: 0.035 },
                    ],
                  },
                ],
                trazos: [],
                aparte: [],
              },
            },
          ],
        },
      }),
  );
  await page.route(/\/librillos\/temas\/\d+\/practica(?:\?|$)/, (route) =>
    route.fulfill({
      json: {
        test: 1,
        flashcards: conTarjetas ? 3 : 0,
        testPagina: 0,
        flashcardsPagina: 0,
        pendientes: { test: { id: intentoId }, flashcards: null },
        progreso,
        progresoPagina: null,
        muestra: {
          pregunta: {
            id: pregunta.id,
            dificultad: 'BASICO',
            descripcion: pregunta.descripcion,
            respuestas: pregunta.respuestas,
          },
          tarjeta: conTarjetas
            ? {
                id: 31,
                dificultad: 'INTERMEDIO',
                descripcion: 'Concepto académico de prueba',
              }
            : null,
        },
        referencias: new URL(route.request().url()).searchParams.has('doc')
          ? [referencia]
          : [],
      },
    }),
  );
  await page.route(
    '**/librillos/temas/' + tema.id + '/practica/test',
    async (route) => {
      const dto = route.request().postDataJSON();
      expect(dto).toMatchObject({
        modo: 'simulacro',
        alcance: 'tema',
      });
      if (sesiones.inicios++) {
        await route.fulfill({
          status: 409,
          json: {
            codigo: 'intento_pendiente',
            id: intentoId,
            origenLibrillo,
            temas: [tema.id],
            coincide: true,
            reemplazable: true,
          },
        });
        return;
      }
      const segundos = Number(dto.segundosPorPregunta);
      if (segundos > 0) {
        duration = segundos;
        const inicio = await page.evaluate(() => Date.now());
        endsAt = new Date(inicio + segundos * 1000).toISOString();
      }
      await route.fulfill({
        status: 201,
        json: { id: intentoId, origenLibrillo },
      });
    },
  );
  await page.route('**/tests/por-id/' + intentoId, (route) => {
    sesiones.cargas++;
    return route.fulfill({
      json: {
        id: intentoId,
        status: finalizada ? 'FINALIZADO' : 'EMPEZADO',
        duration,
        endsAt,
        respuestasCount: Number(contestada),
        preguntas: [
          {
            ...pregunta,
            tema,
            ...(finalizada
              ? { solucion: 'Esta es la solución.', respuestaCorrectaIndex: 0 }
              : {}),
          },
        ],
        respuestas: contestada ? [respuesta] : [],
      },
    });
  });
  await page.route('**/tests/registrar-respuesta', (route) => {
    contestada = true;
    return route.fulfill({ json: respuesta });
  });
  await page.route('**/tests/finalizar-test/' + intentoId, (route) => {
    sesiones.finalizaciones++;
    finalizada = true;
    return route.fulfill({ json: {} });
  });
  await page.route(
    '**/librillos/temas/' +
      tema.id +
      '/practica/test/' +
      intentoId +
      '/resultado',
    (route) =>
      route.fulfill({
        json: { total: 1, aciertos: 1, fallos: 0, blancas: 0, nota: 10 },
      }),
  );
  await page.route('**/practica/historial?tipo=*', (route) =>
    route.fulfill({
      json: {
        siguienteCursor: null,
        items: finalizada
          ? [
              {
                id: intentoId,
                fecha: '2026-11-25T08:00:00.000Z',
                mixto: true,
                total: 1,
                aciertos: 1,
                fallos: 0,
                blancas: 0,
              },
            ]
          : [],
      },
    }),
  );
  return {
    page,
    tema,
    sinPdf,
    sesiones,
    referencia,
    documentoBloqueado: backend.DOC + 2,
  };
}

async function irAlTema(page: Page, temaId: number) {
  // Esta suite conserva la cobertura del visor/banco anterior; el motor
  // común tiene su propia suite y no comparte el fixture de anotaciones V1.
  await page.goto('/app/librillos?tema=' + temaId + '&vista=pdf-clasico');
}

test.use({ colorScheme: 'light' });

test('lector común presenta test, PDF y tarjetas en horizontal y alterna paneles en vertical sin iniciar sesiones', async ({
  context,
}) => {
  test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
  const { page, tema, sesiones } = await abrir(
    context,
    { width: 1180, height: 820 },
    true,
  );
  await irAlTema(page, tema.id);
  const panel = page.getByRole('region', { name: 'Práctica', exact: true });
  const lector = page.locator('app-previa-librillos-pdf');
  const tarjetas = page.locator('.tarjetas-estudio');
  const papel = lector.locator('.hoja-pdf');
  await expect(panel.getByText(pregunta.descripcion)).toBeVisible();
  await expect(
    tarjetas.getByText('Concepto académico de prueba'),
  ).toBeVisible();
  await expect(tarjetas.getByText('Del tema', { exact: true })).toBeVisible();
  await expect(papel).toBeVisible();
  const [izquierda, central, derecha] = await Promise.all([
    panel.boundingBox(),
    lector.locator('.lectura-pdf').boundingBox(),
    tarjetas.boundingBox(),
  ]);
  expect(izquierda!.x + izquierda!.width).toBeLessThanOrEqual(central!.x + 1);
  expect(central!.x + central!.width).toBeLessThanOrEqual(derecha!.x + 1);
  await expect(panel.getByRole('button', { name: 'Hacer test' })).toBeVisible();
  await expect(
    tarjetas.getByRole('button', { name: 'Repasar flashcards' }),
  ).toBeVisible();
  expect(izquierda!.width).toBeGreaterThanOrEqual(1180 * 0.24);
  expect(derecha!.width).toBeGreaterThanOrEqual(1180 * 0.22);
  const izquierdaToggle = page.getByRole('button', {
    name: 'Panel de práctica',
  });
  const derechaToggle = page.getByRole('button', {
    name: 'Panel de tarjetas y notas',
  });
  await izquierdaToggle.click();
  await expect(panel).toBeHidden();
  await derechaToggle.click();
  await expect(tarjetas).toBeHidden();
  await expect
    .poll(
      async () => (await lector.locator('.lectura-pdf').boundingBox())!.width,
    )
    .toBeGreaterThan(1000);
  await izquierdaToggle.click();
  await derechaToggle.click();
  await expect(panel).toBeVisible();
  await expect(tarjetas).toBeVisible();
  await capturarApariencia(page, 'lector-comun-1180');
  for (const [width, height] of [
    [820, 1180],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => {
        const caja = (await page
          .locator('app-layout .layout-content')
          .boundingBox())!;
        return [caja.x, caja.y, caja.width, caja.height];
      })
      .toEqual([0, 0, width, height]);
    const pestanas = page.getByRole('navigation', {
      name: 'Vista del Temario',
    });
    await expect(papel).toBeVisible();
    await expect
      .poll(
        async () =>
          (await papel.boundingBox())!.width <=
          (await lector.locator('.espacio-pdf').boundingBox())!.width,
      )
      .toBe(true);
    await expect(panel).toBeHidden();
    await expect(tarjetas).toBeHidden();
    await capturarApariencia(page, 'lector-comun-' + width);
    await pestanas.getByRole('button', { name: 'Práctica' }).click();
    await expect(panel.getByText(pregunta.descripcion)).toBeVisible();
    await expect(papel).toBeHidden();
    await capturarApariencia(page, 'lector-comun-test-' + width);
    await pestanas.getByRole('button', { name: 'Anotaciones' }).click();
    await expect(
      tarjetas.getByText('Concepto académico de prueba'),
    ).toBeVisible();
    await expect(
      lector.getByPlaceholder('Escribe una nota sobre esta página'),
    ).toHaveValue('Nota de la primera hoja');
    await capturarApariencia(page, 'lector-comun-tarjetas-' + width);
    await pestanas.getByRole('button', { name: 'Lectura' }).click();
    await expect(papel).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  expect(sesiones.inicios).toBe(0);
  expect(sesiones.finalizaciones).toBe(0);
});

test('apariencia del campus mantiene zoom, posición, nota y respuesta en el visor PDF', async ({
  context,
}) => {
  test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
  const { page, tema, sesiones } = await abrir(context, {
    width: 1440,
    height: 950,
  });
  await irAlTema(page, tema.id);
  const lector = page.locator('app-previa-librillos-pdf');
  const panel = page.getByRole('region', { name: 'Práctica', exact: true });
  const papel = lector.locator('.hoja-pdf');
  const espacio = lector.locator('.espacio-pdf');
  await page.route('**/librillo/pdf/anotaciones', (route) => {
    const body = route.request().postDataJSON();
    return route.fulfill({
      json: {
        generacion: body.generacion,
        partes: body.partes.map(
          ({
            pagina,
            base,
            valor,
          }: {
            pagina: number;
            base: number;
            valor: unknown;
          }) => ({ pagina, version: base + 1, valor }),
        ),
      },
    });
  });
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 1 de 2');
  await expect(lector.locator('.texto-pdf')).toContainText(
    'Documento de prueba R07',
  );
  await lector
    .getByRole('button', { name: 'Anotaciones', exact: true })
    .click();
  const nota = lector.getByPlaceholder('Escribe una nota sobre esta página');
  await nota.fill('Nota sintética en el PDF');
  const ancho = async () => (await papel.boundingBox())!.width;
  const inicial = await ancho();
  const ampliar = lector.getByRole('button', { name: 'Ampliar zoom' });
  await ampliar.click();
  await ampliar.click();
  await expect.poll(ancho).toBeGreaterThan(inicial);
  await expect
    .poll(() => espacio.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeGreaterThan(35);
  await expect(lector.locator('.texto-pdf')).toContainText(
    'Documento de prueba R07',
  );
  const zoom = await ancho();
  const posicion = await espacio.evaluate((el) => {
    el.scrollTo({ left: 35, behavior: 'instant' });
    return el.scrollLeft;
  });
  expect(posicion).toBeGreaterThan(0);
  const arte = () =>
    papel.locator('canvas').evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const lienzo = await arte();
  const descargas = sesiones.descargasPdf;
  await capturarApariencia(page, 'lector-pdf-claro');
  await cambiarApariencia(page, 'dark');
  await expect(espacio).toHaveCSS('background-color', 'rgb(21, 30, 43)');
  await expect(lector.locator('.barra-pdf')).toHaveCSS(
    'background-color',
    'rgb(32, 43, 59)',
  );
  await expect(nota).toHaveCSS('color', 'rgb(241, 245, 249)');
  await expect(nota).toHaveValue('Nota sintética en el PDF');
  const canvas = papel.locator('canvas');
  const original = lector.getByRole('button', {
    name: 'Ver colores originales',
  });
  await expect(original).toHaveAttribute('aria-pressed', 'false');
  await expect(canvas).not.toHaveCSS('filter', 'none');
  await expect(papel.locator('.texto-pdf')).toHaveCSS('filter', 'none');
  await capturarApariencia(page, 'lector-pdf-oscuro');
  await original.click();
  await expect(original).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas).toHaveCSS('filter', 'none');
  await original.press('Space');
  await expect(canvas).not.toHaveCSS('filter', 'none');
  await page.emulateMedia({ media: 'print' });
  await expect(canvas).toHaveCSS('filter', 'none');
  await expect(original).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(canvas).not.toHaveCSS('filter', 'none');
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 1 de 2');
  expect(await ancho()).toBe(zoom);
  expect(await arte()).toBe(lienzo);
  expect(await espacio.evaluate((el) => el.scrollLeft)).toBe(posicion);
  expect(sesiones.descargasPdf).toBe(descargas);

  await lector
    .getByRole('button', { name: 'Anotaciones', exact: true })
    .click();
  await panel.getByText('Opciones de práctica', { exact: true }).click();
  const modo = panel.getByLabel('Modo', { exact: true });
  await expect(modo).toHaveCSS('background-color', 'rgb(32, 43, 59)');
  await modo.selectOption('simulacro');
  await panel.getByRole('button', { name: 'Hacer simulacro' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Simulacro', exact: true });
  const opcion = dialogo.getByRole('button', { name: /Primera opción/ });
  await opcion.press('Enter');
  await expect(opcion).toHaveAttribute('aria-pressed', 'true');
  await expect(dialogo.locator('.p-dialog-content')).toHaveCSS(
    'background-color',
    'rgb(32, 43, 59)',
  );
  await expect(opcion).toHaveCSS('color', 'rgb(241, 245, 249)');
  await capturarApariencia(page, 'practica-oscuro');
  await cambiarApariencia(page, 'light');
  await expect(opcion).toHaveAttribute('aria-pressed', 'true');
  await expect(dialogo.locator('.p-dialog-content')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
  await expect(dialogo.getByTestId('solucion-container')).toHaveCount(0);
  await capturarApariencia(page, 'practica-claro');
  expect(sesiones.inicios).toBe(1);
});

test('ofrece práctica junto al PDF y también en temas sin documento', async ({
  context,
}) => {
  test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
  const { page, tema, sinPdf, sesiones, documentoBloqueado } = await abrir(
    context,
    {
      width: 1440,
      height: 950,
    },
  );
  await irAlTema(page, tema.id);

  const panel = page.getByRole('region', { name: 'Práctica', exact: true });
  const lector = page.locator('app-previa-librillos-pdf');
  await expect(panel).toBeVisible();
  await expect(panel.getByText(pregunta.descripcion)).toBeVisible();
  await expect(panel.getByText('Del tema', { exact: true })).toBeVisible();
  expect(sesiones.inicios).toBe(0);
  await expect(lector).toBeVisible();
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 1 de 2');
  await expect(
    page.getByRole('button', { name: 'Volver al campus' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Original · Estatutos' }),
  ).toBeVisible();
  const notas = lector.getByRole('button', {
    name: 'Anotaciones',
    exact: true,
  });
  await expect(notas).toHaveCount(1);
  await expect(lector.locator('.barra-pdf')).toContainText('Anotaciones');
  await notas.click();
  await expect(
    lector.getByPlaceholder('Escribe una nota sobre esta página'),
  ).toHaveValue('Nota de la primera hoja');
  await notas.click();
  await expect(notas).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.getByRole('combobox', { name: 'Tema', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('combobox', { name: 'Documento', exact: true }),
  ).toHaveCount(0);
  const ayudas = [
    ['Reducir zoom', 'Alejar el documento'],
    ['Ampliar zoom', 'Acercar el documento'],
    ['Girar página', 'Girar la página 90°'],
    ['Marcar un área', 'Seleccionar una zona del PDF para resaltarla'],
    ['Escribir en la hoja', 'Dibujar o escribir a mano sobre el PDF'],
  ];
  for (const [accion, texto] of ayudas) {
    await lector.getByRole('button', { name: accion, exact: true }).hover();
    await expect(page.getByRole('tooltip')).toHaveText(texto);
  }
  await page.mouse.move(0, 0);
  const girar = lector.getByRole('button', {
    name: 'Girar página',
    exact: true,
  });
  await girar.focus();
  await expect(page.getByRole('tooltip')).toHaveText('Girar la página 90°');
  await girar.blur();
  const lapiz = lector.getByRole('button', { name: 'Escribir en la hoja' });
  const fondoNormal = await lapiz.evaluate(
    (boton) => getComputedStyle(boton).backgroundColor,
  );
  await lapiz.click();
  await page.mouse.move(0, 0);
  await expect(lapiz).toHaveAttribute('aria-pressed', 'true');
  await expect(lapiz).toHaveCSS('box-shadow', 'none');
  await expect(lapiz).not.toHaveCSS('background-color', fondoNormal);
  const area = lector.getByRole('button', { name: 'Marcar un área' });
  await page.keyboard.press('Shift+Tab');
  await expect(area).toBeFocused();
  await expect(area).toHaveCSS('outline-style', 'solid');
  await area.press('Space');
  await expect(area).toHaveAttribute('aria-pressed', 'true');
  await expect(lapiz).toHaveAttribute('aria-pressed', 'false');
  await expect(area).not.toHaveCSS('box-shadow', /inset/);
  const rectLector = (await lector.boundingBox())!;
  const rectPanel = (await panel.boundingBox())!;
  expect(rectPanel.x + rectPanel.width).toBeLessThanOrEqual(rectLector.x + 1);
  const rectTarjetas = (await page.locator('.tarjetas-estudio').boundingBox())!;
  const rectHoja = (await lector.locator('.lectura-pdf').boundingBox())!;
  expect(rectHoja.x + rectHoja.width).toBeLessThanOrEqual(rectTarjetas.x + 1);
  await expect(
    page.getByRole('link', { name: 'Abrir edición interactiva' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Volver al campus' }),
  ).toBeVisible();
  await page.goto(
    '/app/librillos?tema=' + tema.id + '&doc=' + documentoBloqueado,
  );
  await expect(page.getByText(/Este documento está bloqueado/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await irAlTema(page, sinPdf.id);
  const avisoSinDocumento = page.getByText(
    'Este tema todavía no tiene un PDF disponible.',
  );
  await expect(avisoSinDocumento).toBeVisible();
  const aviso = (await avisoSinDocumento.boundingBox())!;
  const practica = (await panel.boundingBox())!;
  expect(aviso.y + aviso.height).toBeLessThanOrEqual(practica.y);
  await expect(panel.getByRole('button', { name: 'Hacer test' })).toBeEnabled();
  const historial = panel.getByRole('button', {
    name: 'Ver historial del tema',
  });
  await historial.click();
  const dialogo = page.getByRole('dialog', { name: 'Historial del tema' });
  await expect(
    dialogo.getByText('Aún no hay sesiones finalizadas', { exact: false }),
  ).toBeVisible();
  const cambioFiltro = page.waitForRequest(
    (request) =>
      request.url().includes('/practica/historial') &&
      new URL(request.url()).searchParams.get('tipo') === 'flashcards',
  );
  await dialogo.getByLabel('Actividad').selectOption({ label: 'Flashcards' });
  await cambioFiltro;
  expect((await dialogo.boundingBox())?.width).toBeLessThanOrEqual(1100);
  await dialogo.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(historial).toBeFocused();
  expect(sesiones.inicios).toBe(0);
  await expect(lector).toHaveCount(0);
});

test('en móvil cierra sin perder el intento ni el PDF y vuelve desde una referencia a la misma corrección', async ({
  context,
}) => {
  test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
  const { page, tema, sesiones, referencia } = await abrir(context, {
    width: 390,
    height: 844,
  });
  await irAlTema(page, tema.id);

  const pestanas = page.getByRole('navigation', { name: 'Vista del Temario' });
  const panel = page.getByRole('region', { name: 'Práctica', exact: true });
  const lector = page.locator('app-previa-librillos-pdf');
  await page.evaluate(() => {
    const ayuda = document.createElement('button');
    ayuda.id = 'ai-widget-btn';
    ayuda.textContent = 'Asistente de Estudio';
    Object.assign(ayuda.style, {
      position: 'fixed',
      bottom: '0',
      right: '0',
      zIndex: '9999',
      display: 'block',
    });
    document.body.append(ayuda);
  });
  const ayuda = page.locator('#ai-widget-btn');
  await expect(ayuda).toBeHidden();
  await expect(lector).toBeVisible();
  await expect(page.locator('app-layout .bar')).toBeHidden();
  await expect(panel).toBeHidden();
  await pestanas
    .getByRole('button', { name: 'Anotaciones', exact: true })
    .click();
  await expect(
    pestanas.getByRole('button', { name: 'Anotaciones', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    pestanas.getByRole('button', { name: 'Anotaciones', exact: true }),
  ).toHaveCSS('border-bottom-width', '0px');
  const nota = lector.getByRole('textbox', {
    name: 'Tu nota para esta página',
  });
  await expect(nota).toHaveValue('Nota de la primera hoja');
  const marca = lector.getByRole('button', {
    name: 'Quitar subrayado Fragmento de estudio',
  });
  await expect(marca).toBeVisible();
  await expect(
    page.getByRole('tablist', { name: 'Secciones del Temario' }),
  ).toHaveCount(0);
  await pestanas.getByRole('button', { name: 'Lectura', exact: true }).click();
  await pestanas
    .getByRole('button', { name: 'Anotaciones', exact: true })
    .click();
  await expect(nota).toHaveValue('Nota de la primera hoja');
  await expect(marca).toHaveCount(1);
  await pestanas.getByRole('button', { name: 'Práctica', exact: true }).click();
  await expect(lector).toBeHidden();
  await expect(panel).toBeVisible();
  await panel.getByText('Opciones de práctica', { exact: true }).click();
  await panel.getByLabel('Modo', { exact: true }).selectOption('simulacro');
  const empezar = panel.getByRole('button', { name: 'Hacer simulacro' });
  const urlAntes = page.url();
  await empezar.click();
  const dialogo = page.getByRole('dialog', { name: 'Simulacro', exact: true });
  const cerrar = dialogo.getByRole('button', { name: 'Cerrar', exact: true });
  await expect(cerrar).toBeFocused();
  await expect(ayuda).toBeHidden();
  await expect
    .poll(() => dialogo.boundingBox())
    .toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expect(dialogo.locator('.p-dialog-content')).toHaveCSS(
    'overflow-y',
    'auto',
  );
  const opcion = dialogo.getByRole('button', { name: /Primera opción/ });
  await opcion.press('Enter');
  await expect(opcion).toHaveAttribute('aria-pressed', 'true');
  await expect(dialogo.getByTestId('solucion-container')).toHaveCount(0);
  await expect(dialogo.getByTestId('cronometro')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialogo).toHaveCount(0);
  await expect(ayuda).toBeHidden();
  await expect(empezar).toBeFocused();
  await expect(page).toHaveURL(urlAntes);
  expect(sesiones.finalizaciones).toBe(0);

  await pestanas
    .getByRole('button', { name: 'Anotaciones', exact: true })
    .click();
  await expect(nota).toHaveValue('Nota de la primera hoja');
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 1 de 2');
  await pestanas.getByRole('button', { name: 'Práctica', exact: true }).click();
  await empezar.click();
  await expect(opcion).toHaveAttribute('aria-pressed', 'true');
  expect(sesiones.inicios).toBe(2);
  await dialogo.getByRole('button', { name: 'Corregir simulacro' }).click();
  await expect(
    dialogo.getByTestId('indicador-resultado').locator('strong'),
  ).toHaveText('10');
  const tabResultado = dialogo.getByRole('tab', {
    name: 'Resultado',
    exact: true,
  });
  const tabHistorial = dialogo.getByRole('tab', {
    name: 'Historial del tema',
    exact: true,
  });
  await tabResultado.press('ArrowRight');
  await expect(tabHistorial).toHaveAttribute('aria-selected', 'true');
  await expect(dialogo.getByText('Varios temas')).toBeVisible();
  await expect(
    dialogo
      .getByRole('list', { name: 'Sesiones finalizadas' })
      .getByTestId('distribucion-practica'),
  ).toBeVisible();
  await tabHistorial.press('ArrowLeft');
  await expect(tabResultado).toHaveAttribute('aria-selected', 'true');
  await dialogo.getByRole('button', { name: 'Ver corrección' }).click();
  await expect(dialogo.getByTestId('solucion-texto')).toContainText(
    'Esta es la solución.',
  );
  const cargasAntesDelSalto = sesiones.cargas;
  await dialogo.getByRole('button', { name: /Ver en el texto/ }).click();
  const volver = page.getByRole('button', { name: 'Volver a la corrección' });
  await expect(volver).toBeFocused();
  await expect
    .poll(() => new URL(page.url()).searchParams.get('referencia'))
    .toBe(String(referencia.id));
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 2 de 2');
  await expect(lector.locator('.referencia-activa')).toBeVisible();
  await expect(lector).toBeVisible();
  await expect(panel).toBeHidden();
  await volver.click();
  await expect(dialogo.getByTestId('solucion-texto')).toContainText(
    'Esta es la solución.',
  );
  await expect(
    dialogo.getByRole('button', { name: /Ver en el texto/ }),
  ).toBeFocused();
  expect(sesiones.cargas).toBe(cargasAntesDelSalto);
  await cerrar.click();
  await expect(dialogo).toHaveCount(0);
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 2 de 2');
  await expect(volver).toHaveCount(0);
  expect(sesiones.descargasPdf).toBe(1);
  await page.getByRole('button', { name: 'Volver al campus' }).click();
  await expect(page).toHaveURL(/vista=documentos/);
  await expect(ayuda).toBeVisible();
  await expect(page.locator('app-layout .bar')).toBeVisible();
});

test('el tiempo del simulacro vence mientras su ventana está cerrada', async ({
  context,
}) => {
  test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
  const { page, tema, sesiones } = await abrir(context, {
    width: 1440,
    height: 950,
  });
  await page.clock.install();
  await irAlTema(page, tema.id);

  const panel = page.getByRole('region', { name: 'Práctica', exact: true });
  await panel.getByText('Opciones de práctica', { exact: true }).click();
  await panel.getByLabel('Modo', { exact: true }).selectOption('simulacro');
  await panel
    .getByLabel('Tiempo por pregunta', { exact: true })
    .selectOption({ label: '45 segundos' });
  const empezar = panel.getByRole('button', { name: 'Hacer simulacro' });
  const dialogo = page.getByRole('dialog', { name: 'Simulacro', exact: true });
  await empezar.click();
  await expect(dialogo.getByTestId('cronometro')).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(dialogo).toHaveCount(0);
  await page.clock.fastForward(60_000);
  expect(sesiones.finalizaciones).toBe(0);

  await empezar.click();
  await expect(
    dialogo.getByRole('tab', { name: 'Resultado', exact: true }),
  ).toBeVisible();
  expect(sesiones.inicios).toBe(2);
  expect(sesiones.finalizaciones).toBe(1);
});

test('mantiene el lector abierto si fallan el guardado remoto y la copia local', async ({
  context,
}) => {
  test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
  const { page, tema } = await abrir(context, { width: 1440, height: 950 });
  await page.addInitScript(() => {
    const guardar = Storage.prototype.setItem;
    Storage.prototype.setItem = function (clave, valor) {
      if (clave.startsWith('librillo-pdf:') && clave.endsWith(':borradores')) {
        throw new DOMException(
          'Almacenamiento bloqueado en QA',
          'QuotaExceededError',
        );
      }
      guardar.call(this, clave, valor);
    };
  });
  let falloRemoto = true;
  let intentos = 0;
  await page.route('**/librillo/pdf/anotaciones', (route) => {
    intentos++;
    if (falloRemoto) return route.fulfill({ status: 503, json: {} });
    const { partes } = route.request().postDataJSON();
    return route.fulfill({
      json: {
        generacion: 0,
        partes: partes.map(
          ({ pagina, valor }: { pagina: number; valor: unknown }) => ({
            pagina,
            version: 2,
            valor,
          }),
        ),
      },
    });
  });
  await irAlTema(page, tema.id);
  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click();
  const nota = page.getByRole('textbox', { name: 'Tu nota para esta página' });
  await expect(nota).toHaveValue('Nota de la primera hoja');
  await nota.fill('Cambios que deben seguir visibles');
  const volver = page.getByRole('button', { name: 'Volver al campus' });
  await volver.click();
  await expect.poll(() => intentos).toBeGreaterThan(0);
  await expect(
    page.getByRole('button', { name: /Reintentar guardado/ }).first(),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/app\/librillos/);
  await expect(nota).toHaveValue('Cambios que deben seguir visibles');
  await page.getByRole('button', { name: 'Volver al campus' }).click();
  await expect(
    page.getByText(/No se pudieron guardar los cambios/),
  ).toBeVisible();
  await expect(nota).toHaveValue('Cambios que deben seguir visibles');
  falloRemoto = false;
  await volver.click();
  await expect(page).toHaveURL(/vista=documentos/);
  await expect(page.locator('.lateral-bar')).toBeVisible();
  await page.locator('.lateral-bar .perfil').click();
  await expect(page).toHaveURL(/\/app\/profile$/);
});

test('repasa tarjetas de una página con su sesión, resultado e historial reales del campus', async ({
  context,
}) => {
  test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
  const { page, tema, sesiones } = await abrir(
    context,
    { width: 390, height: 844 },
    true,
  );
  const doc = servidorEstudio().DOC;
  const revision = 'a'.repeat(64);
  const origen = {
    temaId: tema.id,
    doc,
    revision,
    pagina: 2,
    modo: 'practica',
    alcance: 'pagina',
  };
  const tarjeta = {
    id: 31,
    identificador: 'QA-31',
    temaId: tema.id,
    tema,
    descripcion: 'Concepto académico de prueba',
    solucion: 'Solución académica de prueba',
    dificultad: 'INTERMEDIO',
  };
  let inicios = 0,
    finalizaciones = 0,
    respuesta = false;
  await page.route(/\/librillos\/temas\/\d+\/practica(?:\?|$)/, (route) => {
    const pagina =
      new URL(route.request().url()).searchParams.get('pagina') === '2';
    const progreso = {
      preguntas: { total: 0, vistas: 0, acertadas: 0 },
      tarjetas: {
        total: 1,
        vistas: Number(respuesta),
        dominadas: Number(respuesta),
      },
    };
    return route.fulfill({
      json: {
        test: 0,
        flashcards: 1,
        testPagina: 0,
        flashcardsPagina: pagina ? 1 : 0,
        progreso,
        progresoPagina: pagina ? progreso : null,
        pendientes: { test: null, flashcards: null },
        referencias: [],
        muestra: {
          pregunta: null,
          tarjeta: {
            id: tarjeta.id,
            dificultad: tarjeta.dificultad,
            descripcion: tarjeta.descripcion,
          },
        },
      },
    });
  });
  await page.route('**/practica/flashcards', (route) => {
    inicios++;
    expect(route.request().postDataJSON()).toMatchObject({
      alcance: 'pagina',
      doc,
      revision,
      pagina: 2,
      cantidad: 1,
    });
    return route.fulfill({
      status: 201,
      json: { id: 403, origenLibrillo: origen },
    });
  });
  await page.route('**/flashcards/por-id/403', (route) =>
    route.fulfill({
      json: {
        id: 403,
        status: finalizaciones ? 'FINALIZADO' : 'EMPEZADO',
        flashcards: [
          {
            id: 71,
            flashcardId: tarjeta.id,
            flashcard: tarjeta,
            respuesta: respuesta ? { estado: 'BIEN' } : null,
          },
        ],
      },
    }),
  );
  await page.route('**/flashcards/registrar-respuesta', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      testId: 403,
      testItemId: 71,
      flashcardId: tarjeta.id,
      estado: 'BIEN',
    });
    respuesta = true;
    return route.fulfill({ json: {} });
  });
  await page.route('**/flashcards/finalizar-test/403', (route) => {
    finalizaciones++;
    return route.fulfill({ json: {} });
  });
  await page.route('**/flashcards/test-stats/403', (route) =>
    route.fulfill({
      json: {
        estado: {
          BIEN: { count: 1 },
          REVISAR: { count: 0 },
          MAL: { count: 0 },
        },
      },
    }),
  );
  await page.route('**/practica/historial?tipo=flashcards', (route) =>
    route.fulfill({
      json: {
        siguienteCursor: null,
        items: [
          {
            id: 403,
            fecha: '2026-12-07T05:00:00.000Z',
            mixto: false,
            total: 1,
            aprendidas: 1,
            paraRepasar: 0,
            dificultad: 0,
          },
        ],
      },
    }),
  );
  await irAlTema(page, tema.id);
  const lector = page.locator('app-previa-librillos-pdf');
  await page.getByLabel('Ir a página').selectOption('2');
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 2 de 2');
  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click();
  const panel = page.locator('.tarjetas-estudio');
  await expect(panel.getByText('De esta página')).toBeVisible();
  const empezar = panel.getByRole('button', { name: 'Repasar flashcards' });
  await empezar.click();
  const dialogo = page.getByRole('dialog', { name: 'Repaso de flashcards' });
  await expect(dialogo.getByTestId('flashcard-descripcion')).toContainText(
    tarjeta.descripcion,
  );
  await expect(dialogo.getByText('Página 2', { exact: true })).toBeVisible();
  await capturarApariencia(page, 'pdf-repaso-enunciado-390');
  await dialogo.getByTestId('ver-solucion-btn').click();
  await expect(dialogo.getByTestId('flashcard-solucion')).toContainText(
    tarjeta.solucion,
  );
  await dialogo.getByTestId('btn-bien').click();
  await expect(
    dialogo.getByTestId('indicador-resultado').locator('strong'),
  ).toHaveText('1');
  await dialogo.getByRole('tab', { name: 'Historial del tema' }).click();
  await expect(
    dialogo.getByRole('list', { name: 'Sesiones finalizadas' }),
  ).toBeVisible();
  await capturarApariencia(page, 'pdf-repaso-historial-390');
  await dialogo.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(empezar).toBeFocused();
  await page.getByRole('button', { name: 'Lectura', exact: true }).click();
  await expect(page.getByTestId('pagina-librillo')).toHaveText('Página 2 de 2');
  expect(inicios).toBe(1);
  expect(finalizaciones).toBe(1);
  expect(sesiones.descargasPdf).toBe(1);
});

for (const rol of ['ADMIN', 'SUPERADMIN'] as const) {
  test(
    'PDF administrativo ' + rol + ' usa solo lectura y banco académico',
    async ({ context }) => {
      test.skip(process.env['ESTUDIO_QA_VARIANTE'] !== 'staging');
      const backend = servidorEstudio();
      const page = await backend.preparar(context, 1, rol);
      await page.route('**/api/app-config/modulos', (route) =>
        route.fulfill({
          json: {
            DOCUMENTACION: true,
            TEST: true,
            FLASHCARDS: true,
            LIBRILLOS: true,
            LIBRILLO_PDF_INTERACTIVO: true,
          },
        }),
      );

      await page.setViewportSize({ width: 1180, height: 820 });
      const doc = backend.DOC;
      const tema = backend.TEMA;
      const revision = 'a'.repeat(64);
      const pedidos: { method: string; path: string }[] = [];
      page.on('request', (req) => {
        const url = new URL(req.url());
        if (url.hostname === 'api-staging.tecnikafire.com')
          pedidos.push({ method: req.method(), path: url.pathname });
      });
      await page.route('**/documentos/administracion', (route) =>
        route.fulfill({
          json: {
            data: [
              {
                id: doc,
                identificador: 'Mapa académico',
                fileName: 'mapa.pdf',
                url: 'fixture',
                temaId: tema,
                tema: { id: tema, numero: 4, descripcion: 'Tema de prueba' },
                esPublico: true,
              },
            ],
            pagination: { count: 1 },
          },
        }),
      );
      await page.route('**/documentos/' + doc + '/previa-pdf', (route) => {
        expect(route.request().method()).toBe('GET');
        return route.fulfill({
          contentType: 'application/pdf',
          headers: {
            'X-Librillo-Revision': revision,
            'Access-Control-Expose-Headers': 'X-Librillo-Revision',
          },
          body: documentoPdf(),
        });
      });
      await page.route(
        '**/documentos/' + doc + '/librillo/pdf/editor?*',
        (route) =>
          route.fulfill({ json: { revision, paginas: 2, referencias: [] } }),
      );
      await page.route('**/preguntas', (route) => {
        expect(route.request().postDataJSON().where.temaId).toBe(tema);
        return route.fulfill({
          json: {
            data: [
              {
                id: 1,
                temaId: tema,
                dificultad: 'BASICO',
                descripcion: 'Pregunta académica real de fixture',
                respuestas: ['A', 'B'],
              },
            ],
            pagination: { count: 1 },
          },
        });
      });
      await page.route('**/flashcards', (route) => {
        expect(route.request().postDataJSON().where.temaId).toBe(tema);
        return route.fulfill({
          json: {
            data: [
              {
                id: 2,
                temaId: tema,
                dificultad: 'INTERMEDIO',
                descripcion: 'Tarjeta académica real de fixture',
                solucion: 'Solución de fixture',
              },
            ],
            pagination: { count: 68 },
          },
        });
      });
      await page.goto(
        '/app/librillos?tema=' +
          tema +
          '&doc=' +
          doc +
          '&vista=pdf-clasico&searchTerm=mapa&skip=10&take=20',
      );
      const lector = page.locator('app-previa-librillos-pdf');
      await expect(page.getByTestId('pagina-librillo')).toHaveText(
        'Página 1 de 2',
      );
      await expect(
        page.getByText('Pregunta académica real de fixture'),
      ).toBeVisible();
      await expect(
        page.getByText('Tarjeta académica real de fixture'),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Hacer test' }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Repasar flashcards' }),
      ).toHaveCount(0);
      await page.getByRole('button', { name: 'Ver respuesta' }).click();
      await expect(page.getByText('Solución de fixture')).toBeVisible();
      await page.getByRole('button', { name: 'Ocultar respuesta' }).click();
      await page.getByLabel('Ir a página').selectOption('2');
      await expect(page.getByTestId('pagina-librillo')).toHaveText(
        'Página 2 de 2',
      );
      await lector.getByRole('button', { name: 'Ampliar zoom' }).click();
      await lector.getByRole('button', { name: 'Restaurar vista' }).click();
      for (const [width, height] of [
        [1180, 820],
        [820, 1180],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(async () => {
            const hoja = await lector.locator('.hoja-pdf').boundingBox();
            const espacio = await lector.locator('.espacio-pdf').boundingBox();
            return !!hoja && !!espacio && hoja.width <= espacio.width;
          })
          .toBe(true);
        await capturarApariencia(page, 'lector-admin-' + rol + '-' + width);
        if (width <= 1024) {
          const nav = page.getByRole('navigation', {
            name: 'Vista del Temario',
          });
          await nav.getByRole('button', { name: 'Anotaciones' }).click();
          await expect(
            page.getByText('Cuaderno personal no disponible', { exact: false }),
          ).toBeVisible();
          await expect(
            page.getByRole('textbox', { name: 'Tu nota para esta página' }),
          ).toHaveCount(0);
          await nav.getByRole('button', { name: 'Lectura' }).click();
        }
      }
      const editar = page.getByRole('link', {
        name: 'Editar Librillo',
      });
      await expect(editar).toBeVisible();
      const destino = new URL((await editar.getAttribute('href'))!, page.url());
      expect(destino.pathname).toBe(
        '/app/documentacion/librillo/editor/' + doc,
      );
      expect(destino.searchParams.get('searchTerm')).toBe('mapa');
      expect(destino.searchParams.get('skip')).toBe('10');
      expect(destino.searchParams.has('pagina')).toBe(false);
      expect(destino.searchParams.has('referencia')).toBe(false);
      // La vista administrativa y su editor comparten la misma descarga sin progreso.
      expect(pedidos.filter((p) => /\/download$/.test(p.path))).toEqual([]);
      await page.route('**/documentos/' + doc + '/librillo/gestion', (route) =>
        route.fulfill({
          json: {
            documentoId: doc,
            titulo: 'Mapa académico',
            formato: 'pdf',
            revisionContenido: revision,
            revision: 'editorial-fixture',
            paginas: 2,
            publicado: true,
            material: { items: [], marcas: [] },
          },
        }),
      );
      await editar.click();
      await expect(
        page.getByRole('banner', { name: 'Edición del Librillo' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Vínculos existentes' }).click();
      await expect(
        page.locator('app-librillo-editor .hoja-pdf canvas'),
      ).toBeVisible();
      expect(pedidos.filter((p) => /\/download$/.test(p.path))).toEqual([]);
      await expect(
        page.getByRole('button', { name: 'Volver al campus' }),
      ).toBeVisible();
      await page.goBack();
      await expect(page.getByTestId('pagina-librillo')).toHaveText(
        'Página 2 de 2',
      );
      await page.getByRole('link', { name: 'Editar Librillo' }).click();
      await page
        .getByRole('banner', { name: 'Edición del Librillo' })
        .getByRole('button', { name: 'Volver al campus' })
        .click();
      await expect(page).toHaveURL(/\/app\/documentacion\?/);
      const lista = new URL(page.url());
      expect(lista.searchParams.get('searchTerm')).toBe('mapa');
      expect(lista.searchParams.get('skip')).toBe('10');
      const personal = pedidos.filter((p) =>
        /\/practica|\/librillo\/pdf\/(anotaciones|importar|reiniciar)/.test(
          p.path,
        ),
      );
      expect(personal).toEqual([]);
      expect(
        await page.evaluate(() =>
          Object.keys(localStorage).filter(
            (k) =>
              k.startsWith('previa-librillo:') || k.startsWith('librillo-pdf:'),
          ),
        ),
      ).toEqual([]);
    },
  );
}
