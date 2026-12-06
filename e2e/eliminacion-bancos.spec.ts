import { expect, Page, test } from '@playwright/test';
import path from 'node:path';
import admin from './fixtures/user-admin.json';
import alumno from './fixtures/user-alumno.json';
import { loginAsRoleMock } from './helpers/auth.helper';

type Banco = 'preguntas' | 'flashcards';
type Rol = 'ADMIN' | 'ALUMNO' | 'SUPERADMIN';
type Origen = 'ACADEMIA' | 'ALUMNOS';

const tema = { id: 8, numero: 8, descripcion: 'Comunicaciones de emergencia' };
const fecha = '2026-12-01T10:00:00.000Z';

function registro(
  id: number,
  identificador: string,
  rol: Rol | 'SUPERADMIN' | null,
  overrides = {},
) {
  return {
    id,
    identificador,
    createdBy: rol ? { rol } : null,
    createdById: rol === 'ALUMNO' ? alumno.id : null,
    descripcion:
      'Durante una intervención coordinada, ¿cómo se comunica el relevo de un equipo y en qué momento se confirma la recepción del mensaje?',
    tema,
    temaId: tema.id,
    dificultad: 'INTERMEDIO',
    generadoPorIA: id % 2 === 0,
    relevancia: [],
    createdAt: fecha,
    examenId: null,
    ...overrides,
  };
}

interface Filtro {
  skip: number;
  take: number;
  searchTerm: string;
  where?: {
    origen?: Origen;
    createdAt?: { gte?: string; lt?: string };
  };
}

async function simularBanco(
  page: Page,
  banco: Banco,
  rol: Rol,
  baseURL: string,
) {
  const origenFront = new URL(baseURL).origin;
  await page.context().route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origenFront) return route.continue();
    if (url.port === '3000' && url.hostname === 'localhost')
      return route.fulfill({ json: [] });
    return route.abort();
  });

  const codigo = banco === 'preguntas' ? 'P' : 'F';
  const academia = Array.from({ length: 11 }, (_, i) =>
    registro(
      i + 1,
      `${codigo}8.${100 + i}`,
      i === 0 ? null : i % 2 === 0 ? 'ADMIN' : 'SUPERADMIN',
    ),
  );
  const temaAlumnos = {
    id: 9,
    numero: 9,
    descripcion: 'Conducción de emergencia',
  };
  const temaAntiguo = {
    id: 10,
    numero: 10,
    descripcion: 'Equipos de intervención',
  };
  const publica = registro(21, `${codigo}9.201`, 'ALUMNO', {
    dificultad: 'PUBLICAS',
    tema: temaAlumnos,
    temaId: temaAlumnos.id,
  });
  const privada = registro(22, `${codigo}9.202`, 'ALUMNO', {
    dificultad: 'PRIVADAS',
    tema: temaAlumnos,
    temaId: temaAlumnos.id,
  });
  const ajena = registro(23, `${codigo}9.203`, 'ALUMNO', {
    createdById: 7,
    tema: temaAlumnos,
    temaId: temaAlumnos.id,
  });
  const antigua = registro(24, `${codigo}10.204`, 'ADMIN', {
    createdAt: '2026-11-30T12:00:00.000Z',
    tema: temaAntiguo,
    temaId: temaAntiguo.id,
  });
  const local = registro(25, `${codigo}10.205`, 'ADMIN', {
    examenId: 9,
    tema: temaAntiguo,
    temaId: temaAntiguo.id,
  });
  const filas = [
    ...academia,
    publica,
    privada,
    ajena,
    antigua,
    ...(banco === 'preguntas' ? [local] : []),
  ];
  const filtros: Filtro[] = [];
  const selecciones: Filtro[] = [];
  const revisados: number[][] = [];
  const confirmados: number[][] = [];
  const respuestas = new Map([
    [academia[0].id, 3],
    [academia[1].id, 2],
    [publica.id, 1],
  ]);

  const elegibles = (filtro: Partial<Filtro>) =>
    filas.filter((fila) => {
      if (fila.examenId != null) return false;
      if (rol === 'ALUMNO' && fila.createdById !== alumno.id) return false;
      const esAlumno = fila.createdBy?.rol === 'ALUMNO';
      const origen = filtro.where?.origen;
      if (origen && (origen === 'ALUMNOS') !== esAlumno) return false;
      const { gte, lt } = filtro.where?.createdAt ?? {};
      if ((gte && fila.createdAt < gte) || (lt && fila.createdAt >= lt))
        return false;
      return fila.identificador.includes(filtro.searchTerm ?? '');
    });

  await page.route(
    (url) =>
      url.hostname === 'localhost' &&
      url.port === '3000' &&
      url.pathname.startsWith(`/${banco}`),
    (route) => {
      const url = new URL(route.request().url());
      if (route.request().method() !== 'POST') return route.fallback();
      if (url.pathname === `/${banco}${rol === 'ALUMNO' ? '/alumno' : ''}`) {
        const filtro = route.request().postDataJSON() as Filtro;
        filtros.push(filtro);
        const resultado = elegibles(filtro);
        return route.fulfill({
          json: {
            data: resultado.slice(filtro.skip, filtro.skip + filtro.take),
            pagination: { ...filtro, count: resultado.length },
          },
        });
      }

      if (url.pathname === `/${banco}/eliminacion-masiva/seleccion`) {
        const filtro = route.request().postDataJSON() as Filtro;
        selecciones.push(filtro);
        return route.fulfill({
          json: { ids: elegibles(filtro).map(({ id }) => id) },
        });
      }

      const { ids, primeraEntrada = 0 } = route.request().postDataJSON() as {
        ids: number[];
        primeraEntrada?: number;
      };
      const material = filas.filter(({ id }) => ids.includes(id));
      if (
        material.length !== ids.length ||
        material.some(
          (fila) =>
            fila.examenId != null ||
            (rol !== 'ALUMNO'
              ? fila.createdBy?.rol === 'ALUMNO'
              : fila.createdById !== alumno.id),
        )
      ) {
        return route.fulfill({ status: 409, json: {} });
      }
      if (url.pathname.endsWith('/revision')) {
        revisados.push(ids);
        const temaRevisado = material[0].tema;
        return route.fulfill({
          json: {
            tamanoPagina: 10,
            respuestasVinculadas: ids.reduce(
              (total, id) => total + (respuestas.get(id) ?? 0),
              0,
            ),
            temas: [
              {
                ...temaRevisado,
                seleccionadas: ids.length,
                restantes: elegibles({}).filter(
                  (fila) =>
                    fila.temaId === temaRevisado.id && !ids.includes(fila.id),
                ).length,
              },
            ],
            entradas: material
              .slice(primeraEntrada, primeraEntrada + 10)
              .map(({ id, identificador, descripcion, tema: temaEntrada }) => ({
                id,
                identificador,
                descripcion,
                temaNumero: temaEntrada.numero,
              })),
          },
        });
      }
      if (url.pathname === `/${banco}/eliminacion-masiva`) {
        confirmados.push(ids);
        for (const id of ids)
          filas.splice(
            filas.findIndex((fila) => fila.id === id),
            1,
          );
        return route.fulfill({ json: { eliminadas: ids.length } });
      }
      return route.fallback();
    },
  );
  await loginAsRoleMock(page, {
    rol,
    userFixture: rol === 'ALUMNO' ? alumno : { ...admin, rol },
  });
  return {
    academia,
    publica,
    privada,
    ajena,
    antigua,
    local,
    filtros,
    selecciones,
    revisados,
    confirmados,
  };
}

async function filtrosBanco(page: Page) {
  await page.getByRole('button', { name: 'Filtros', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: 'Filtros' });
  await expect(dialogo).toBeVisible();
  return dialogo;
}

const pantallas = [
  { nombre: 'móvil', width: 390, height: 844 },
  { nombre: 'tablet-vertical', width: 820, height: 1180 },
  { nombre: 'tablet-horizontal', width: 1180, height: 820 },
  { nombre: 'escritorio', width: 1440, height: 900 },
];
const capturas = process.env['E2E_BANCOS_CAPTURAS'];

test.use({
  locale: 'es-ES',
  timezoneId: 'Europe/Madrid',
  serviceWorkers: 'block',
});

for (const banco of ['preguntas', 'flashcards'] as const) {
  const singular = banco === 'preguntas' ? 'pregunta' : 'flashcard';
  test(`${banco}: superadmin protege los aportes del alumno y revisa material de academia`, async ({ page, baseURL }) => {
    const datos = await simularBanco(page, banco, 'SUPERADMIN', baseURL!);
    await page.goto('/app/test/' + banco);
    const filtro = await filtrosBanco(page);
    await filtro.locator('p-dropdown').last().click();
    await page.getByRole('option', {name:'Alumnos', exact:true}).click();
    await filtro.getByRole('button', {name:'Aplicar'}).click();
    await expect(page.getByText(datos.ajena.identificador, {exact:true})).toBeVisible();
    await expect(page.getByRole('button', {name:`Eliminar ${singular}`})).toHaveCount(0);
    await page.getByRole('button', { name:'Seleccionar', exact:true }).click();
    await expect(page.getByText(datos.academia[0].identificador, {exact:true})).toBeVisible();
    await expect(page.getByText(datos.ajena.identificador, {exact:true})).toHaveCount(0);
    await page.getByRole('checkbox', {name:'Seleccionar página', exact:true}).press('Space');
    await page.getByRole('button', {name:'Eliminar', exact:true}).click();
    const dialog = page.getByRole('dialog', { name:`¿Eliminar 10 ${banco}?` });
    await expect(dialog.getByText('5 respuestas vinculadas')).toBeVisible();
    await dialog.getByRole('button', {name:'Cancelar'}).click();
    expect(datos.confirmados).toEqual([]);
  });
  test(`${banco}: dos marcas consecutivas se acumulan aunque la vista aún no se haya repintado`, async ({
    page,
    baseURL,
  }) => {
    const datos = await simularBanco(page, banco, 'ADMIN', baseURL!);
    await page.goto('/app/test/' + banco);
    await page
      .getByRole('button', { name: 'Seleccionar', exact: true })
      .click();
    const filas = page.locator(
      'app-generic-list .item-container input[type=checkbox]',
    );
    await expect(filas.first()).toBeEnabled();
    await expect
      .poll(() => datos.filtros.at(-1)?.where?.origen)
      .toBe('ACADEMIA');
    await filas.evaluateAll((inputs) => {
      // Simula dos cambios antes del siguiente ciclo de renderizado de Angular.
      (inputs[0] as HTMLInputElement).click();
      (inputs[1] as HTMLInputElement).click();
    });
    await expect(filas.nth(0)).toBeChecked();
    await expect(filas.nth(1)).toBeChecked();
    await expect(page.getByLabel('Acciones de la selección')).toContainText(
      '2 seleccionadas',
    );
  });

  test(`${banco}: la selección de página conserva las marcas de otras páginas y filtros`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    const datos = await simularBanco(page, banco, 'ADMIN', baseURL!);
    await page.goto(`/app/test/${banco}`);
    const lista = page.locator('app-generic-list');
    const entrada = page.getByRole('button', {
      name: 'Seleccionar',
      exact: true,
    });
    const pie = page.getByLabel('Acciones de la selección', { exact: true });
    const buscador = lista.getByPlaceholder(`Buscar ${banco}`);
    const posicionBuscador = (await buscador.boundingBox())!;
    const posicionBoton = (await entrada.boundingBox())!;
    const pathname = new URL(page.url()).pathname;
    expect(posicionBoton).toMatchObject({ width: 44, height: 44 });
    expect(posicionBoton.x + posicionBoton.width).toBeLessThan(
      posicionBuscador.x,
    );
    await expect(lista.getByRole('checkbox')).toHaveCount(0);
    await entrada.click();
    await expect(
      lista.getByRole('button', { name: 'Salir de selección' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(new URL(page.url()).pathname).toBe(pathname);
    expect(await buscador.boundingBox()).toEqual(posicionBuscador);
    await expect(pie).toBeHidden();
    const primera = lista.getByRole('checkbox', {
      name: 'Seleccionar ' + datos.academia[0].identificador,
      exact: true,
    });
    const pagina = lista.getByRole('checkbox', {
      name: 'Seleccionar página',
      exact: true,
    });
    await primera.press('Space');
    await expect(primera).toBeChecked();
    await expect(pagina).toBeChecked({ indeterminate: true });
    await expect(pie).toBeInViewport({ ratio: 0.99 });
    await lista.getByRole('button', { name: 'Next Page' }).click();
    const ultima = lista.getByRole('checkbox', {
      name: 'Seleccionar ' + datos.academia.at(-1)!.identificador,
      exact: true,
    });
    await expect(ultima).toBeEnabled();
    await expect(ultima).not.toBeChecked();
    await expect(pie).toContainText('0 en esta página');
    await expect(pie).toContainText('1 en otras vistas');
    await pagina.press('Space');
    await expect(ultima).toBeChecked();
    await pagina.press('Space');
    await expect(ultima).not.toBeChecked();
    await ultima.press('Space');
    await lista.getByRole('button', { name: 'Previous Page' }).click();
    await expect(primera).toBeChecked();
    await expect(pagina).toBeChecked({ indeterminate: true });
    const busca = page.getByPlaceholder(`Buscar ${banco}`);
    await busca.fill(datos.academia[1].identificador);
    await expect(lista.locator('.item-container')).toHaveCount(1);
    await expect(pagina).not.toBeChecked();
    await pie.getByRole('button', { name: 'Eliminar', exact: true }).click();
    const revision = page.getByRole('dialog', {
      name: `¿Eliminar 2 ${banco}?`,
    });
    await expect(revision).toContainText(datos.academia[0].identificador);
    await expect(revision).toContainText(datos.academia.at(-1)!.identificador);
    expect(datos.revisados.at(-1)).toEqual([
      datos.academia[0].id,
      datos.academia.at(-1)!.id,
    ]);
    await revision.getByRole('button', { name: 'Cancelar' }).click();
    expect(datos.confirmados).toEqual([]);
    await pie.getByRole('button', { name: 'Desmarcar', exact: true }).click();
    await expect(pie).toBeHidden();
    await lista.getByRole('button', { name: 'Salir de selección' }).click();
    await expect(lista.getByRole('checkbox')).toHaveCount(0);
  });

  for (const { nombre, width, height } of pantallas) {
    test.describe(`${banco} · ${nombre}`, () => {
      test.use({ viewport: { width, height } });

      test('admin consulta alumnos, selecciona academia y recupera su filtro', async ({
        page,
        baseURL,
      }) => {
        const datos = await simularBanco(page, banco, 'ADMIN', baseURL!);
        await page.goto(`/app/test/${banco}`);
        const buscador = page.getByPlaceholder(`Buscar ${banco}`);
        await expect(buscador).toBeVisible();
        expect((await buscador.boundingBox())?.width).toBeGreaterThan(180);
        const fila = (identificador: string) =>
          page.locator('.item-container').filter({
            has: page.getByText(identificador, { exact: true }),
          });
        await expect(
          fila(datos.academia[0].identificador).getByRole('button', {
            name: `Eliminar ${singular}`,
          }),
        ).toBeVisible();

        const filtro = await filtrosBanco(page);
        await filtro.locator('p-dropdown').last().click();
        await page
          .getByRole('option', { name: 'Alumnos', exact: true })
          .click();
        await filtro.getByLabel('Fecha de creación desde').fill('2026-12-01');
        await filtro.getByLabel('Fecha de creación hasta').fill('2026-12-01');
        if (capturas && banco === 'preguntas' && nombre.startsWith('tablet-')) {
          await expect(page.locator('.p-dropdown-panel')).toBeHidden();
          await page.screenshot({
            animations: 'disabled',
            path: path.join(capturas, `admin-${banco}-${nombre}-filtros.png`),
          });
        }
        await filtro.getByRole('button', { name: 'Aplicar' }).click();
        await expect(fila(datos.ajena.identificador)).toBeVisible();
        await expect(
          page.getByRole('button', { name: `Eliminar ${singular}` }),
        ).toHaveCount(0);
        const createdAt = {
          gte: '2026-11-30T23:00:00.000Z',
          lt: '2026-12-01T23:00:00.000Z',
        };
        expect(datos.filtros.at(-1)?.where).toEqual({
          origen: 'ALUMNOS',
          createdAt,
        });

        await page
          .getByRole('button', { name: 'Seleccionar', exact: true })
          .click();
        await expect(fila(datos.academia[0].identificador)).toBeVisible();
        await expect(fila(datos.ajena.identificador)).toHaveCount(0);
        await expect(fila(datos.antigua.identificador)).toHaveCount(0);
        await expect(fila(datos.local.identificador)).toHaveCount(0);
        await expect(
          page.getByRole('button', { name: `Editar ${singular}` }),
        ).toHaveCount(0);
        expect(datos.filtros.at(-1)?.where).toEqual({
          origen: 'ACADEMIA',
          createdAt,
        });
        const filtroSeleccion = await filtrosBanco(page);
        await expect(
          filtroSeleccion.getByText('Origen del material'),
        ).toHaveCount(0);
        await filtroSeleccion.getByRole('button', { name: 'Aplicar' }).click();

        await page
          .getByRole('checkbox', { name: 'Seleccionar página', exact: true })
          .press('Space');
        await page
          .getByRole('button', {
            name: 'Seleccionar los 11 resultados',
            exact: true,
          })
          .click();
        await expect(
          page
            .getByLabel('Acciones de la selección')
            .getByText('11 seleccionadas', { exact: true }),
        ).toBeVisible();
        expect(datos.selecciones.at(-1)?.where).toEqual({
          origen: 'ACADEMIA',
          createdAt,
        });
        if (capturas && nombre.startsWith('tablet-')) {
          await page.screenshot({
            animations: 'disabled',
            path: path.join(capturas, `admin-${banco}-${nombre}-seleccion.png`),
          });
        }

        await page
          .getByRole('button', { name: 'Eliminar', exact: true })
          .click();
        const revision = page.getByRole('dialog', {
          name: `¿Eliminar 11 ${banco}?`,
        });
        await expect(
          revision.getByText('5 respuestas vinculadas'),
        ).toBeVisible();
        await expect(
          revision.getByText(`El tema tendrá 0 ${banco}.`),
        ).toBeVisible();
        expect(datos.confirmados).toEqual([]);
        if (capturas && nombre.startsWith('tablet-')) {
          await page.screenshot({
            animations: 'disabled',
            path: path.join(capturas, `admin-${banco}-${nombre}-revision.png`),
          });
        }
        await revision.getByRole('button', { name: 'Next Page' }).click();
        await expect(
          revision.getByText(datos.academia.at(-1)!.identificador, {
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          revision.getByText('5 respuestas vinculadas'),
        ).toBeVisible();
        await revision
          .getByRole('button', { name: `Eliminar 11 ${banco}` })
          .click();
        await expect(
          page.getByText(`No hay ${banco} disponibles`),
        ).toBeVisible();
        expect(datos.confirmados).toEqual([datos.academia.map(({ id }) => id)]);

        await page.getByRole('button', { name: 'Salir de selección' }).click();
        await expect(fila(datos.ajena.identificador)).toBeVisible();
        expect(datos.filtros.at(-1)?.where).toEqual({
          origen: 'ALUMNOS',
          createdAt,
        });
        await expect(
          page.getByRole('button', { name: `Eliminar ${singular}` }),
        ).toHaveCount(0);

        await page
          .getByRole('button', { name: 'Seleccionar', exact: true })
          .click();
        await expect(
          page.getByText(`No hay ${banco} disponibles`),
        ).toBeVisible();
        const filtrosRestantes = await filtrosBanco(page);
        await filtrosRestantes
          .getByRole('button', { name: 'Limpiar filtros' })
          .click();
        await expect(fila(datos.antigua.identificador)).toBeVisible();
        await page.getByRole('button', { name: 'Salir de selección' }).click();
        await expect(fila(datos.ajena.identificador)).toBeVisible();
        expect(datos.filtros.at(-1)?.where).toEqual({ origen: 'ALUMNOS' });
      });

      test('alumno revisa el borrado de sus entradas pública y privada', async ({
        page,
        baseURL,
      }) => {
        const datos = await simularBanco(page, banco, 'ALUMNO', baseURL!);
        await page.goto(`/app/test/alumno/${banco}`);
        const filaPublica = page.locator('.item-container').filter({
          has: page.getByText(datos.publica.identificador, { exact: true }),
        });
        await expect(filaPublica).toBeVisible();
        await expect(
          page.getByText(datos.ajena.identificador, { exact: true }),
        ).toHaveCount(0);
        const filtro = await filtrosBanco(page);
        await expect(filtro.getByText('Origen del material')).toHaveCount(0);
        await expect(filtro.getByText('Fecha de creación desde')).toBeVisible();
        await filtro.getByRole('button', { name: 'Aplicar' }).click();

        await filaPublica
          .getByRole('button', { name: `Eliminar ${singular}` })
          .click();
        const individual = page.getByRole('dialog', {
          name: `¿Eliminar 1 ${singular}?`,
        });
        await expect(
          individual.getByText('1 respuesta vinculada'),
        ).toBeVisible();
        await individual.getByRole('button', { name: 'Cancelar' }).click();
        expect(datos.revisados).toEqual([[datos.publica.id]]);
        expect(datos.confirmados).toEqual([]);

        await page
          .getByRole('button', { name: 'Seleccionar', exact: true })
          .click();
        await page
          .getByRole('checkbox', {
            name: 'Seleccionar página',
            exact: true,
          })
          .press('Space');
        await page
          .getByRole('button', { name: 'Eliminar', exact: true })
          .click();
        const revision = page.getByRole('dialog', {
          name: `¿Eliminar 2 ${banco}?`,
        });
        await expect(revision.getByText('1 respuesta vinculada')).toBeVisible();
        await expect(
          revision.getByText(datos.privada.identificador, { exact: true }),
        ).toBeVisible();
        expect(datos.filtros.at(-1)?.where?.origen).toBeUndefined();
        if (capturas && nombre.startsWith('tablet-')) {
          await page.screenshot({
            animations: 'disabled',
            path: path.join(capturas, `alumno-${banco}-${nombre}-revision.png`),
          });
        }
        await revision
          .getByRole('button', { name: `Eliminar 2 ${banco}` })
          .click();
        await expect(
          page.getByText(`No hay ${banco} disponibles`),
        ).toBeVisible();
        expect(datos.confirmados).toEqual([
          [datos.publica.id, datos.privada.id],
        ]);
      });
    });
  }
}
