import { salidaCampus } from './librillo-salida.fixture';
import { expect, test } from '@playwright/test';
import {
  html,
  preparar,
  revisionR12,
  capacidades,
} from './librillo-comun.fixture';
import { visor } from './estudio.fixture';

test('el editor textual único guarda y publica material sin exponer el borrador ni editar la fuente', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const adminContext = await browser.newContext({
    viewport: { width: 1180, height: 820 },
  });
  const alumnoContext = await browser.newContext();
  try {
    const {
      page: admin,
      id,
      tema,
    } = await preparar(adminContext, {
      admin: true,
      r12: true,
      sinPdf: true,
      editor: true,
    });
    const { page: alumno } = await preparar(alumnoContext, {
      r12: true,
      sinPdf: true,
    });
    const ancla = {
      formato: 'r12',
      hoja: 1,
      ev: [['Texto R12 sintético 1', 0, false]],
    };
    const inicial: any = {
      items: [
        {
          id: 't',
          origen: 'r12',
          claveEvaluacion: 'et',
          tipo: 'test',
          contenido: {
            q: 'Pregunta original',
            o: ['Uno', 'Dos', 'Tres', 'Cuatro'],
            ok: 0,
            d: 2,
            exp: 'Explicación original',
            trampa: 'Trampa de origen',
            metadataQA: { editorial: true },
          },
          anclas: [ancla],
        },
        {
          id: 'c',
          origen: 'r12',
          claveEvaluacion: 'ec',
          tipo: 'cards',
          contenido: { f: 'Tarjeta de origen', b: 'Reverso original', d: 2 },
          anclas: [ancla],
        },
        {
          id: 'd',
          origen: 'r12',
          claveEvaluacion: 'ed',
          tipo: 'datos',
          contenido: { q: 'Dato de origen', v: 'Valor original', g: 'c' },
          anclas: [ancla],
        },
      ],
      marcas: [{ id: 'm', origen: 'r12', tipo: 'SUGERIDO', d: 2, ancla }],
    };
    let publicada = structuredClone(inicial),
      borrador: any = null,
      rev = 'rev-1',
      intentos = 0,
      nuevo = 1;
    const mutaciones: string[] = [];
    admin.on('request', (r) => {
      if (
        r.method() !== 'GET' &&
        /\/librillo\/(?:editor-r12|guardar)|\/(preguntas|flashcards)(?:\/|$)/.test(
          new URL(r.url()).pathname,
        )
      )
        mutaciones.push(r.url());
    });
    await admin.route(
      '**/documentos/' + id + '/librillo/gestion**',
      async (r) => {
        const req = r.request(),
          ruta = new URL(req.url()).pathname;
        if (ruta.endsWith('/texto')) {
          const pagina = Number(new URL(req.url()).searchParams.get('pagina'));
          return r.fulfill({
            json: {
              documentoId: id,
              formato: 'r12',
              revisionContenido: revisionR12,
              pagina,
              paginas: 2,
              total: 1,
              sinTexto: false,
              segmentos: [
                {
                  id: 'seg-' + pagina,
                  texto: 'Texto R12 sintético ' + pagina,
                  bloque: 0,
                },
              ],
            },
          });
        }
        if (req.method() !== 'GET') {
          intentos++;
          const body = req.postDataJSON();
          if (body.revision !== rev)
            return r.fulfill({ status: 409, json: {} });
          if (ruta.endsWith('/publicar')) {
            publicada = structuredClone(borrador);
            borrador = null;
          } else {
            borrador = structuredClone(borrador ?? publicada);
            for (const op of body.operaciones) {
              const marca = op.tipo === 'marca',
                lista = marca ? borrador.marcas : borrador.items;
              const index = lista.findIndex((x: any) => x.id === op.id),
                anterior = lista[index];
              if (op.op === 'eliminar') {
                lista.splice(index, 1);
                continue;
              }
              const actual = {
                ...anterior,
                id: op.id ?? 'nuevo-' + nuevo,
                origen: anterior?.origen ?? 'documental',
                ...(marca
                  ? {
                      tipo: op.tipoMarca,
                      ancla: op.anclas[0],
                      color: op.color,
                      d: op.d,
                    }
                  : {
                      tipo: op.tipo,
                      contenido: { ...anterior?.contenido, ...op.contenido },
                      anclas: op.anclas,
                      claveEvaluacion:
                        anterior?.claveEvaluacion ?? 'eval-' + nuevo,
                    }),
              };
              expect(op.contenido?.metadataQA).toBeUndefined();
              if (index >= 0) lista[index] = actual;
              else {
                lista.push(actual);
                nuevo++;
              }
            }
          }
          rev = 'rev-' + intentos;
        }
        return r.fulfill({
          json: {
            documentoId: id,
            titulo: 'Documento sintético',
            formato: 'r12',
            paginas: 2,
            revisionContenido: revisionR12,
            revision: rev,
            publicado: !borrador,
            material: borrador ?? publicada,
          },
        });
      },
    );
    for (const page of [admin, alumno])
      await page.route(
        '**/documentos/' + id + '/librillo/estudio**',
        async (r) => {
          const u = new URL(r.request().url()),
            previa = page === admin,
            material =
              previa && u.searchParams.get('vista') === 'borrador'
                ? (borrador ?? publicada)
                : publicada;
          if (u.pathname.endsWith('/app'))
            return r.fulfill({
              contentType: 'text/html',
              body: html('r12', previa).replace(
                /window\.TF_MATERIAL=.*?;window\.TF_BOOT/s,
                () =>
                  'window.TF_MATERIAL=' +
                  JSON.stringify({ ...material, reemplazaR12: true }) +
                  ';window.TF_BOOT',
              ),
            });
          if (u.pathname.endsWith('/estudio'))
            return r.fulfill({
              json: {
                versionMotor: 2,
                formato: 'r12',
                revisionContenido: revisionR12,
                titulo: 'Documento sintético',
                paginas: 2,
                material,
                capacidades,
              },
            });
          // Las peticiones de perfil del alumno siguen en el stub del fixture.
          return r.fallback();
        },
      );
    await alumno.goto(
      '/app/documentacion/alumno/librillo/' + id + '?tema=' + tema.id,
    );
    const lector = visor(alumno);
    await expect(
      lector.getByText('Pregunta original', { exact: true }),
    ).toBeAttached();
    await admin.goto(
      '/app/documentacion/librillo/editor-r12/' + id + '?temaId=' + tema.id,
    );
    await expect(admin).toHaveURL(/librillo\/editor\//);
    const previa = visor(admin);
    await expect(previa.locator('html')).toHaveClass(/r12-editorial/);
    await expect(
      previa.getByRole('button', { name: 'Editar texto' }),
    ).toHaveCount(0);
    const formulario = admin
      .getByRole('dialog')
      .filter({ has: admin.getByRole('button', { name: 'Guardar borrador' }) });
    const guardar = async () => {
      await formulario
        .getByRole('button', { name: 'Guardar borrador' })
        .click();
      await expect(formulario).toBeHidden();
    };
    const editar = async (titulo: string) => {
      await admin.getByRole('button', { name: /^Material/ }).click();
      const fila = admin
        .getByRole('dialog', { name: 'Material del documento' })
        .locator('li')
        .filter({ hasText: titulo });
      await fila.getByRole('button', { name: 'Editar' }).click();
      await expect(formulario).toBeVisible();
    };
    const geometria = async (
      ancho: number,
      alto: number,
      horizontal: boolean,
    ) => {
      await admin.setViewportSize({ width: ancho, height: alto });
      await expect(
        formulario.getByRole('button', { name: 'Guardar borrador' }),
      ).toBeInViewport();
      const p = (await formulario
          .locator('.contenido-material')
          .boundingBox())!,
        r = (await formulario.locator('.panel-referencias').boundingBox())!;
      expect(horizontal ? r.x >= p.x + p.width : r.y >= p.y + p.height).toBe(
        true,
      );
      expect(
        await formulario
          .locator('.p-dialog-content')
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      ).toBe(true);
      expect((await formulario.boundingBox())!.height).toBeLessThanOrEqual(
        alto,
      );
    };
    await previa.getByRole('button', { name: 'Editar tarjeta' }).click();
    await expect(formulario).toBeVisible();
    await formulario.getByLabel('Anverso').fill('Tarjeta corregida');
    await formulario
      .getByLabel('Dificultad')
      .selectOption({ label: 'Difícil' });
    await geometria(1180, 820, true);
    await guardar();
    await editar('Dato de origen');
    await formulario.getByLabel('Valor correcto').fill('Valor revisado');
    await guardar();
    await editar('SUGERIDO');
    await formulario
      .getByLabel('Dificultad')
      .selectOption({ label: 'Difícil' });
    await guardar();
    await editar('Pregunta original');
    await formulario
      .getByLabel('Explicación')
      .fill('Solución editorial actualizada');
    await formulario.getByRole('button', { name: 'Quitar referencia' }).click();
    await formulario
      .getByRole('button', { name: 'Seleccionar referencia' })
      .click();
    await previa.locator('.sheet[data-h="0"] .blk').first().selectText();
    await previa.getByRole('button', { name: 'Usar selección' }).click();
    await expect(
      formulario.getByText(/Hoja 1.*Texto R12 sintético 1/),
    ).toBeVisible();
    await formulario.getByRole('radio', { name: 'Opción C correcta' }).check();
    await geometria(1440, 900, true);
    await geometria(820, 1180, false);
    await geometria(390, 844, false);
    await guardar();
    expect(
      borrador.items.find((i: any) => i.id === 't').contenido.metadataQA,
    ).toEqual({ editorial: true });
    expect(borrador.items.find((i: any) => i.id === 't').contenido.trampa).toBe(
      'Trampa de origen',
    );
    expect(publicada).toEqual(inicial);
    await admin.getByRole('button', { name: 'Vista alumno' }).click();
    await expect(
      previa.getByText('Pregunta original', { exact: true }),
    ).toBeAttached();
    await admin.getByRole('button', { name: 'Editar', exact: true }).click();
    await admin.setViewportSize({ width: 820, height: 1180 });
    await previa.locator('#hojaSel').selectOption('1');
    await admin.getByLabel('Tipo de material').selectOption('cards');
    await admin.getByRole('button', { name: 'Añadir', exact: true }).click();
    await formulario
      .getByLabel('Anverso')
      .fill('Nueva tarjeta de la segunda hoja');
    await formulario.getByLabel('Reverso').fill('Respuesta de prueba');
    await formulario
      .getByRole('button', { name: 'Seleccionar referencia' })
      .click();
    await previa.locator('.sheet[data-h="1"] .blk').first().selectText();
    await previa.getByRole('button', { name: 'Usar selección' }).click();
    await expect(
      formulario.getByText(/Hoja 2.*Texto R12 sintético 2/),
    ).toBeVisible();
    await guardar();
    expect(borrador.items.at(-1).anclas[0].hoja).toBe(2);
    await admin.getByLabel('Tipo de material').selectOption('test');
    await admin.getByRole('button', { name: 'Añadir', exact: true }).click();
    await formulario
      .getByLabel('Enunciado')
      .fill('Pregunta **literal** <texto>');
    for (const letra of ['A', 'B', 'C', 'D'])
      await formulario
        .getByLabel('Opción ' + letra, { exact: true })
        .fill('Opción ' + letra);
    const antesInvalida = intentos;
    await formulario.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(formulario.getByRole('alert')).toBeVisible();
    expect(intentos).toBe(antesInvalida);
    await formulario.getByRole('radio', { name: 'Opción C correcta' }).check();
    await formulario.getByRole('button', { name: 'Eliminar opción A' }).click();
    await expect(
      formulario.getByRole('radio', { name: 'Opción B correcta' }),
    ).toBeChecked();
    await formulario.getByRole('button', { name: 'Eliminar opción B' }).click();
    await expect(
      formulario.getByRole('button', { name: 'Eliminar opción A' }),
    ).toBeDisabled();
    const agregar = formulario.getByRole('button', {
      name: 'Añadir nueva respuesta',
    });
    for (let i = 0; i < 6; i++) await agregar.click();
    await expect(agregar).toBeDisabled();
    for (const letra of ['H', 'G', 'F', 'E', 'D', 'C'])
      await formulario
        .getByRole('button', { name: 'Eliminar opción ' + letra })
        .click();
    await formulario.getByRole('radio', { name: 'Opción B correcta' }).check();
    await formulario
      .getByLabel('Explicación')
      .fill('Explicación literal *sin formato*');
    await formulario.getByLabel('Trampa (opcional)').fill('Trampa editorial');
    await guardar();
    expect(borrador.items.at(-1).contenido).toMatchObject({
      q: 'Pregunta **literal** <texto>',
      o: ['Opción B', 'Opción D'],
      ok: 1,
      exp: 'Explicación literal *sin formato*',
      trampa: 'Trampa editorial',
    });
    const antesCancelar = intentos;
    await admin.getByLabel('Tipo de material').selectOption('cards');
    await admin.getByRole('button', { name: 'Añadir', exact: true }).click();
    await formulario.getByLabel('Anverso').fill('Tarjeta descartada');
    await formulario.getByLabel('Reverso').fill('No guardar');
    await formulario
      .getByRole('button', { name: 'Seleccionar referencia' })
      .click();
    await admin.getByRole('button', { name: 'Volver al formulario' }).click();
    await expect(formulario.getByLabel('Anverso')).toHaveValue(
      'Tarjeta descartada',
    );
    await formulario.getByRole('button', { name: 'Cancelar' }).click();
    expect(intentos).toBe(antesCancelar);
    await admin.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(
      admin.getByRole('button', { name: 'Publicar', exact: true }),
    ).toBeDisabled();
    await alumno.reload();
    await expect(
      lector.getByText('Pregunta original', { exact: true }),
    ).toBeAttached();
    await lector.locator('#ab-t [data-act="ans"]').first().click();
    await expect(lector.locator('#ab-t .fb')).toContainText(
      'Solución editorial actualizada',
    );
    await editar('Pregunta original');
    await formulario.getByLabel('Explicación').fill('Trabajo sin sobrescribir');
    rev = 'revision-concurrente';
    await formulario.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(formulario.getByRole('alert')).toContainText('Otra sesión');
    await expect(formulario.getByLabel('Explicación')).toHaveValue(
      'Trabajo sin sobrescribir',
    );
    await expect(formulario.getByLabel('Explicación')).toBeDisabled();
    await expect(formulario.locator('textarea.copia')).toHaveValue(
      /Trabajo sin sobrescribir/,
    );
    await formulario.getByRole('button', { name: 'Cancelar' }).click();
    await salidaCampus(visor(admin)).click();
    await expect(admin).toHaveURL(/\/app\/documentacion(?:\?|$)/);
    expect(mutaciones).toEqual([]);
  } finally {
    await adminContext.close();
    await alumnoContext.close();
  }
});
