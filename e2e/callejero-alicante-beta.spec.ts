/**
 * E2E — beta autónoma del Callejero Alicante.
 *
 * La suite mantiene separados los dos contratos del callejero:
 * - el shell decide el destino a partir de las oposiciones del usuario;
 * - el HTML Alicante funciona de forma autónoma y nunca recibe el JWT/API base
 *   que el wrapper histórico de Valencia entrega por `postMessage`.
 *
 * Los proveedores cartográficos se interceptan para que las pruebas sean
 * deterministas y para detectar cualquier host nuevo que no esté en la lista
 * explícita de dependencias de la beta.
 */
import {
  expect,
  test,
  type FrameLocator,
  type Page,
  type Request,
} from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loginAsRoleMock } from './helpers/auth.helper';
import userAlumnoFixture from './fixtures/user-alumno.json';

type Rol = 'ALUMNO' | 'ADMIN';
type Oposicion = 'VALENCIA_AYUNTAMIENTO' | 'ALICANTE_CPBA';

// Instancia de Leaflet creada por el HTML embebido del callejero. El salto de
// zoom directo evita encadenar diez pulsaciones de UI (cada una con su
// animación y su carga de teselas) dentro del presupuesto de 30 s del test.
declare const mapa: {
  getMaxZoom(): number;
  getZoom(): number;
  setZoom(zoom: number): void;
};

type AuthProbeWindow = Window & {
  __callejeroAuthMessages?: unknown[];
};

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEAQH/XPWsWQAAAABJRU5ErkJggg==',
  'base64',
);

const MALICIOUS_MARKUP =
  '<img data-external-xss src=x onerror="window.__externalXss=1">';

const EXTERNAL_HOSTS = [
  'tile.opentopomap.org',
  'openstreetmap.org',
  'openstreetmap.de',
  'arcgisonline.com',
  'ign.es',
  'idee.es',
  'basemaps.cartocdn.com',
  'nominatim.openstreetmap.org',
  'router.project-osrm.org',
  'overpass-api.de',
];

const MAPAS_CONFIG_SRC = readFileSync(
  resolve(__dirname, '../public/callejero-embed/mapas-config.js'),
  'utf8',
);
function mapasConfigConClave(clave: string): string {
  return MAPAS_CONFIG_SRC.replace("cartoKey: ''", `cartoKey: '${clave}'`);
}
async function servirMapasConfigAlicante(
  page: Page,
  clave: string | null,
): Promise<void> {
  await page.route('**/mapas-config.js', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: clave ? mapasConfigConClave(clave) : MAPAS_CONFIG_SRC,
    }),
  );
}

async function instalarMockProgresoAlicante(
  page: Page,
  escrituras: { method: string; body: unknown }[] = [],
  estadoInicial?: Record<string, unknown>,
): Promise<void> {
  let estado: Record<string, unknown> = estadoInicial ?? {
    v: 2,
    t: 0,
    cats: {},
    hist: [],
    best: 0,
    streak: 0,
    items: {},
    fallos: {},
    superados: {},
    ciclo: {},
  };
  let revision = 1;
  await page.route('**/callejero/mi-progreso/alicante**', async (route) => {
    const method = route.request().method();
    const url = new URL(route.request().url());
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          modalidad: 'alicante',
          versionFormato: 2,
          revision,
          estado,
          actualizadoEn: '2026-10-24T09:00:00.000Z',
        }),
      });
      return;
    }
    if (method === 'PUT' || method === 'POST') {
      const body = route.request().postDataJSON() as {
        estado?: Record<string, unknown>;
      };
      escrituras.push({ method, body });
      estado = body.estado ?? estado;
      revision += 1;
      const importada = url.pathname.endsWith('/importar');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          modalidad: 'alicante',
          versionFormato: 2,
          revision,
          estado,
          actualizadoEn: '2026-10-24T09:00:01.000Z',
          ...(importada ? { importado: true } : {}),
        }),
      });
      return;
    }
    if (method === 'DELETE') {
      escrituras.push({ method, body: null });
      estado = {
        v: 2,
        t: 0,
        cats: {},
        hist: [],
        best: 0,
        streak: 0,
        items: {},
        fallos: {},
        superados: {},
        ciclo: {},
      };
      revision += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          modalidad: 'alicante',
          versionFormato: 2,
          revision,
          estado: null,
          actualizadoEn: '2026-10-24T09:00:02.000Z',
        }),
      });
      return;
    }
    await route.fallback();
  });
}

function esTileExterna(hostname: string): boolean {
  const hosts = [
    'tile.opentopomap.org',
    'arcgisonline.com',
    'ign.es',
    'idee.es',
    'basemaps.cartocdn.com',
  ];
  return hosts.some((h) => hostname === h || hostname.endsWith(`.${h}`));
}

/** Intercepta teselas: falla los hosts indicados, sirve píxel al resto. */
async function instalarTeselasAlicante(
  page: Page,
  hostsEnFallo: Set<string>,
  solicitudes: Request[],
): Promise<void> {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (['localhost', '127.0.0.1'].includes(url.hostname)) {
      await route.fallback();
      return;
    }
    if (!esTileExterna(url.hostname)) {
      await route.fallback();
      return;
    }
    solicitudes.push(route.request());
    const enFallo = [...hostsEnFallo].some(
      (h) => url.hostname === h || url.hostname.endsWith(`.${h}`),
    );
    if (enFallo) {
      await route.abort('failed');
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: {
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
      },
      body: PIXEL_PNG,
    });
  });
}

function peticionesAlHost(
  solicitudes: Request[],
  host: string,
): Request[] {
  return solicitudes.filter(
    (r) =>
      new URL(r.url()).hostname === host ||
      new URL(r.url()).hostname.endsWith(`.${host}`),
  );
}

function peticionesConPath(
  solicitudes: Request[],
  fragmento: string,
): Request[] {
  return solicitudes.filter((r) => r.url().includes(fragmento));
}

function zoomDeAlicante(request: Request): number {
  const raw = request.url();
  const tilematrix = new URL(raw).searchParams.get('tilematrix');
  if (tilematrix) return Number(tilematrix);
  const zParam = raw.match(/[?&]z=(\d+)(?:&|$)/);
  if (zParam) return Number(zParam[1]);
  const match = new URL(raw).pathname.match(/\/(\d+)\/\d+\/\d+(?:\.\w+)?$/);
  return match ? Number(match[1]) : Number.NaN;
}

/** Selecciona una capa base en el control de capas de Leaflet (Alicante).
 *  Usa el input real vía JS: el toggle queda tapado por la lista expandida. */
async function seleccionarBaseAlicante(
  frame: FrameLocator,
  etiqueta: string,
): Promise<void> {
  const ok = await frame.locator('html').evaluate((_el, texto) => {
    const labels = Array.from(
      document.querySelectorAll<HTMLLabelElement>(
        '.leaflet-control-layers-base label',
      ),
    );
    const objetivo = labels.find((l) =>
      (l.textContent || '').includes(texto),
    );
    const input = objetivo?.querySelector('input');
    if (!input) return false;
    input.click();
    return true;
  }, etiqueta);
  if (!ok) throw new Error(`No se encontró la capa base "${etiqueta}"`);
}

/**
 * Espera a que el mapa de Alicante haya terminado su inicialización real.
 *
 * El `fitBounds` inicial se ejecuta después de crear las capas y anima la
 * vista: las primeras teselas llegan enseguida y la vista final pide otra fila
 * ~200 ms después. Capturar el contador antes de que el mapa esté asentado
 * atribuía esas peticiones iniciales al cambio de capa. Se espera a que no
 * haya animación de zoom ni teselas pendientes y a que el contador de
 * peticiones deje de crecer.
 */
async function esperarMapaAlicanteAsentado(
  frame: FrameLocator,
  page: Page,
  solicitudes: Request[],
): Promise<void> {
  await expect
    .poll(
      () =>
        frame
          .locator('#mapa')
          .evaluate(
            (mapa) =>
              !mapa.querySelector('.leaflet-map-pane.leaflet-zoom-anim') &&
              mapa.querySelectorAll(
                'img.leaflet-tile:not(.leaflet-tile-loaded)',
              ).length === 0,
          ),
      { timeout: 15_000 },
    )
    .toBe(true);
  await expect
    .poll(
      async () => {
        const antes = solicitudes.length;
        await page.waitForTimeout(300);
        return solicitudes.length - antes;
      },
      { timeout: 15_000 },
    )
    .toBe(0);
}

/** Marca "Mapa mudo durante el examen" (QZ.mute) antes de arrancar el examen. */
async function activarMudoExamen(frame: FrameLocator): Promise<void> {
  await frame.locator('#qzMute').evaluate((el) => {
    const input = el as HTMLInputElement;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/**
 * Lleva el mapa al zoom máximo de la capa activa (19 con Esri Topo).
 *
 * Se usa la instancia de Leaflet del propio embed en lugar de pulsar zoom-in
 * diez veces: cada pulsación arrastra animación, acción de Playwright y carga
 * de teselas intermedias, y el test completo debe caber en 30 s.
 */
async function subirZoomAlMaximo(frame: FrameLocator): Promise<void> {
  await frame.locator('#mapa').evaluate(() => {
    mapa.setZoom(mapa.getMaxZoom());
  });
}

function usuarioCon(
  oposiciones: Oposicion[],
  rol: Rol = 'ALUMNO',
): Record<string, unknown> {
  return {
    ...userAlumnoFixture,
    rol,
    oposiciones,
    suscripciones: oposiciones.map((oposicion, index) => ({
      ...(userAlumnoFixture.suscripciones[0] ?? {}),
      id: index + 1,
      oposicion,
      status: 'ACTIVE',
    })),
  };
}

function hostPermitido(hostname: string): boolean {
  return EXTERNAL_HOSTS.some(
    (host) => hostname === host || hostname.endsWith(`.${host}`),
  );
}

async function instalarSondaAuth(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scope = window as AuthProbeWindow;
    scope.__callejeroAuthMessages = [];
    window.addEventListener('message', (event) => {
      const data = event.data;
      if (
        data &&
        typeof data === 'object' &&
        typeof (data as { type?: unknown }).type === 'string' &&
        (data as { type: string }).type.startsWith('tf-callejero-auth')
      ) {
        scope.__callejeroAuthMessages?.push(data);
      }
    });
  });
}

async function instalarRedDeterminista(
  page: Page,
  solicitudesExternas: Request[],
  hostsNoPermitidos: string[],
): Promise<void> {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!['http:', 'https:'].includes(url.protocol)) {
      await route.continue();
      return;
    }

    const esLocal = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (esLocal) {
      await route.continue();
      return;
    }

    solicitudesExternas.push(request);
    if (!hostPermitido(url.hostname)) {
      hostsNoPermitidos.push(url.hostname);
      await route.abort('blockedbyclient');
      return;
    }

    const corsHeaders = { 'access-control-allow-origin': '*' };
    if (url.hostname === 'nominatim.openstreetmap.org') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify([
          {
            lat: '38.44557',
            lon: '-0.64365',
            class: 'place',
            type: 'town',
            display_name: `${MALICIOUS_MARKUP}, Alicante, España`,
          },
        ]),
      });
      return;
    }

    if (url.hostname === 'router.project-osrm.org') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({
          code: 'Ok',
          routes: [
            {
              distance: 12_300,
              duration: 900,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [-0.62, 38.43],
                  [-0.64365, 38.44557],
                ],
              },
              legs: [
                {
                  steps: [
                    {
                      distance: 8_000,
                      duration: 500,
                      ref: `A-7${MALICIOUS_MARKUP}`,
                      name: '',
                    },
                    {
                      distance: 4_300,
                      duration: 400,
                      ref: 'CV-820',
                      name: '',
                    },
                  ],
                },
              ],
            },
          ],
        }),
      });
      return;
    }

    if (url.hostname === 'overpass-api.de') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({ elements: [] }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: corsHeaders,
      body: PIXEL_PNG,
    });
  });
}

async function login(
  page: Page,
  oposiciones: Oposicion[],
  rol: Rol = 'ALUMNO',
): Promise<void> {
  await loginAsRoleMock(page, {
    rol,
    email: `${rol.toLowerCase()}-callejero@test.com`,
    userFixture: usuarioCon(oposiciones, rol),
  });
}

async function iframeAlicante(page: Page): Promise<FrameLocator> {
  const iframe = page.locator('[data-testid="callejero-alicante-iframe"]');
  await expect(iframe).toBeVisible({ timeout: 15_000 });
  await expect(iframe).toHaveAttribute(
    'src',
    '/callejero-embed/alicante_16.html?v=17&progreso=1',
  );
  const frame = await iframe.contentFrame();
  if (!frame) throw new Error('No se pudo resolver el iframe Alicante');
  await expect(frame.locator('#app')).toBeVisible({ timeout: 15_000 });
  return frame;
}

test.describe('Callejero Alicante — acceso por oposición', () => {
  test.beforeEach(async ({ page }) => {
    await instalarSondaAuth(page);
    await instalarMockProgresoAlicante(page);
  });

  test('un alumno CPBA entra directamente en Alicante', async ({ page }) => {
    await login(page, ['ALICANTE_CPBA']);
    await page.goto('/app/callejero');

    await expect(page).toHaveURL(/\/app\/callejero\/alicante$/);
    const frame = await iframeAlicante(page);
    await expect(frame.locator('#mapa')).toBeVisible();
    await expect(frame.locator('#beta-aviso')).toContainText('Beta temporal');
  });

  test('un alumno Valencia conserva el embed histórico', async ({ page }) => {
    await login(page, ['VALENCIA_AYUNTAMIENTO']);
    await page.goto('/app/callejero');

    await expect(page).toHaveURL(/\/app\/callejero\/valencia$/);
    await expect(
      page.locator('[data-testid="callejero-embed-iframe"]'),
    ).toHaveAttribute(
      'src',
      '/callejero-embed/valencia_27.html?v=32&progreso=1',
    );
    await expect(
      page.locator('[data-testid="callejero-alicante-iframe"]'),
    ).toHaveCount(0);
  });

  test('un alumno con ambas oposiciones elige el callejero', async ({
    page,
  }) => {
    await login(page, ['VALENCIA_AYUNTAMIENTO', 'ALICANTE_CPBA']);
    await page.goto('/app/callejero');

    await expect(page.getByTestId('callejero-selector')).toBeVisible();
    await expect(
      page.getByTestId('callejero-oposicion-valencia'),
    ).toBeVisible();
    await page.getByTestId('callejero-oposicion-alicante').click();
    await expect(page).toHaveURL(/\/app\/callejero\/alicante$/);
    await iframeAlicante(page);
  });

  test('un alumno sin oposición compatible no puede abrir Alicante', async ({
    page,
  }) => {
    await login(page, []);
    await page.goto('/app/callejero');
    await expect(page.getByTestId('callejero-sin-oposicion')).toBeVisible();

    await page.goto('/app/callejero/alicante');

    await expect(page).toHaveURL(/\/acceso-denegado$/);
    await expect(
      page.locator('[data-testid="callejero-alicante-iframe"]'),
    ).toHaveCount(0);
  });

  test('un administrador puede elegir cualquiera de los dos callejeros', async ({
    page,
  }) => {
    await login(page, [], 'ADMIN');
    await page.goto('/app/callejero');

    await expect(page.getByTestId('callejero-selector')).toBeVisible();
    await expect(
      page.getByTestId('callejero-oposicion-alicante'),
    ).toBeVisible();
    await expect(
      page.getByTestId('callejero-oposicion-valencia'),
    ).toBeVisible();
  });
});

test.describe('Callejero Alicante — beta autónoma', () => {
  let solicitudesExternas: Request[];
  let hostsNoPermitidos: string[];
  let escriturasProgreso: { method: string; body: unknown }[];

  test.beforeEach(async ({ page }) => {
    solicitudesExternas = [];
    hostsNoPermitidos = [];
    escriturasProgreso = [];
    await instalarSondaAuth(page);
    await instalarRedDeterminista(page, solicitudesExternas, hostsNoPermitidos);
    await instalarMockProgresoAlicante(page, escriturasProgreso);
    await login(page, ['ALICANTE_CPBA']);
  });

  test.afterEach(() => {
    expect(hostsNoPermitidos).toEqual([]);
    for (const request of solicitudesExternas) {
      expect(request.headers()['authorization']).toBeUndefined();
    }
  });

  test('carga mapa, recorrido mockeado y solo usa hosts permitidos', async ({
    page,
  }) => {
    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);

    await expect(frame.locator('#mapa.leaflet-container')).toBeVisible();
    expect(
      solicitudesExternas.some((request) =>
        new URL(request.url()).hostname.endsWith('arcgisonline.com'),
      ),
    ).toBe(true);
    expect(
      solicitudesExternas.some((request) =>
        new URL(request.url()).hostname.endsWith('tile.opentopomap.org'),
      ),
    ).toBe(false);
    await expect(frame.locator('#mapa canvas').first()).toBeVisible();
    await frame.locator('#tab2Rec').click();
    await expect(frame.locator('#rec2BoxEscribo')).toBeVisible();
    await frame.locator('#rec2Texto').fill('Agost');
    await frame.locator('#rec2BtnTrazar').click();

    await expect(frame.locator('#rec2pop')).toHaveClass(/show/, {
      timeout: 15_000,
    });
    await expect(frame.locator('#rec2body')).toContainText('12.3 km');
    await expect(frame.locator('#rec2body')).toContainText('A-7');
    expect(
      solicitudesExternas.some(
        (request) =>
          new URL(request.url()).hostname === 'nominatim.openstreetmap.org',
      ),
    ).toBe(true);
    expect(
      solicitudesExternas.some(
        (request) =>
          new URL(request.url()).hostname === 'router.project-osrm.org',
      ),
    ).toBe(true);
  });

  test('conserva la paleta original del mapa y el examen al cambiar el tema del campus', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    const panel = frame.locator('#panel');
    const nombre = frame.locator('.leaflet-tooltip.etq').first();
    await frame.locator('#chk-etiquetas').check();

    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-campus-theme', colorScheme);
      await expect(panel).toHaveCSS('background-color', 'rgb(21, 26, 32)');
      await expect(nombre).toBeVisible();
      await expect(nombre).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(nombre).toHaveCSS('color', 'rgb(27, 33, 41)');
    }

    await frame.locator('#tab2Qz').click();
    await frame.locator('#qzBtnStart').click();
    const enunciado = frame.locator('#qzpop .qp-q');
    await expect(enunciado).toBeVisible();
    const pregunta = await enunciado.innerText();
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-campus-theme', colorScheme);
      await expect(enunciado).toHaveText(pregunta);
      await expect(enunciado).toHaveCSS('color', 'rgb(237, 240, 244)');
      await expect(frame.locator('#qzpop')).toHaveCSS('background-color', 'rgba(21, 26, 32, 0.97)');
    }
  });

  test('el examen guarda progreso en la API y anuncia el ack remoto', async ({ page }) => {
    const legadoOriginal = JSON.stringify({
      v: 2,
      t: 1_761_300_000_000,
      cats: { muni: { ok: 1, tot: 2 } },
      hist: [],
      best: 50,
      streak: 1,
      items: {},
      fallos: {},
      superados: {},
      ciclo: {},
    });
    await page.addInitScript((legacy) => {
      localStorage.setItem('tf_atlas_qz', legacy);
    }, legadoOriginal);
    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    await expect(page.getByRole('status')).toContainText('Guardado en tu cuenta.');
    await expect(frame.locator('#beta-aviso')).not.toContainText(
      'solo en este navegador',
    );

    await frame.locator('#tab2Qz').click();
    await frame.locator('#qzBtnStart').click();
    await expect(frame.locator('#qzpop')).toHaveClass(/show/);

    const opciones = frame.locator('#qp-body .qp-opts .qp-opt');
    const entrada = frame.locator('#qp-in');
    const orden = frame.locator('#qp-order .qp-opt');
    if ((await opciones.count()) > 0) {
      await opciones.first().click();
    } else if ((await entrada.count()) > 0) {
      await entrada.fill('respuesta de prueba');
      await frame.locator('#qp-ok').click();
    } else if ((await orden.count()) > 0) {
      for (let index = 0; index < (await orden.count()); index += 1) {
        await orden.nth(index).click();
      }
    } else {
      // Las preguntas cartográficas se resuelven sobre el centro visible.
      await frame.locator('#mapa').click({ position: { x: 300, y: 220 } });
    }

    await expect(frame.locator('#qp-res')).not.toBeEmpty();
    const progreso = await frame
      .locator('html')
      .evaluate(() => localStorage.getItem('tf_atlas_qz'));
    expect(progreso).toBeTruthy();
    expect(JSON.parse(progreso ?? '{}')).toHaveProperty('cats');
    expect(
      await frame.locator('html').evaluate(() =>
        localStorage.getItem('tf_atlas_qz'),
      ),
    ).toBe(legadoOriginal);
    await expect
      .poll(() => escriturasProgreso.some((request) => request.method === 'PUT'))
      .toBe(true);
    const guardado = escriturasProgreso.find((request) => request.method === 'PUT');
    expect(guardado?.body).toMatchObject({
      versionFormato: 2,
      estado: { cats: expect.any(Object), hist: expect.any(Array) },
    });
    await expect(page.getByRole('status')).toContainText('Guardado en tu cuenta.');
  });

  test('renderiza el progreso remoto hostil como texto y no ejecuta markup', async ({
    page,
  }) => {
    const ataque = '<img data-progress-xss src=x onerror="window.__progressXss=1">';
    const progresoHostil = {
      v: 2,
      t: 0,
      cats: {},
      hist: [{ d: ataque, lv: 'medio', pct: 75, ok: 3, tot: 4 }],
      best: 0,
      streak: 0,
      items: {},
      fallos: {
        'muni:Agost|mun': {
          id: 'muni:Agost',
          t: 'mun',
          c: 'muni',
          n: ataque,
          p: ataque,
          r: ataque,
          ok: 0,
          ko: 1,
          f: 100,
          u: 0,
        },
      },
      superados: {},
      ciclo: {},
    };
    await page.unroute('**/callejero/mi-progreso/alicante**');
    await instalarMockProgresoAlicante(page, escriturasProgreso, progresoHostil);
    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    const stats = frame.locator('#qzStats');

    await expect(page.getByRole('status')).toContainText('Guardado en tu cuenta.');
    await expect(frame.locator('#qzSyncStatus')).toContainText('Guardado en tu cuenta.');
    await expect(stats).toContainText(ataque);
    await expect(stats.locator('[data-progress-xss]')).toHaveCount(0);
    await expect
      .poll(() =>
        frame
          .locator('html')
          .evaluate(
            () =>
              (window as Window & { __progressXss?: number }).__progressXss ??
              null,
          ),
      )
      .toBeNull();
    await expect(stats.locator('.qz-fallo .nm')).toHaveAttribute('title', ataque);
    await expect(stats).toContainText('Últimos exámenes');
    await expect(stats.locator('.qz-hist')).toContainText(
      `${ataque} · Medio · 75% (3/4)`,
    );
  });

  test('standalone conserva y no ejecuta un progreso local con cats anidado corrupto', async ({
    page,
  }) => {
    const progresoCorrupto = JSON.stringify({
      v: 2,
      t: 0,
      cats: { muni: null },
      hist: [],
      best: 0,
      streak: 0,
      items: {},
      fallos: {},
      superados: {},
      ciclo: {},
    });
    const erroresPagina: string[] = [];
    page.on('pageerror', (error) => erroresPagina.push(error.message));
    await page.addInitScript((estado) => {
      localStorage.setItem('tf_atlas_qz', estado);
    }, progresoCorrupto);

    await page.goto('/callejero-embed/alicante_16.html?v=17');

    await expect(page.locator('#qzBtnStart')).toBeDisabled();
    await expect(page.locator('#qzSyncStatus')).toContainText(
      'formato inválido',
    );
    expect(
      await page.evaluate(() => localStorage.getItem('tf_atlas_qz')),
    ).toBe(progresoCorrupto);
    expect(erroresPagina).toEqual([]);
    await expect(page.locator('[data-progress-xss]')).toHaveCount(0);
  });

  test('escapa nombres y vías devueltos por proveedores externos', async ({
    page,
  }) => {
    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);

    await frame.locator('#tab2Rec').click();
    await frame.locator('#rec2Texto').fill('resultado externo');
    const sugerencia = frame.locator('#rec2Sug .osm-item');
    await expect(sugerencia).toBeVisible({ timeout: 5_000 });
    await expect(sugerencia).toContainText(MALICIOUS_MARKUP);
    await expect(frame.locator('[data-external-xss]')).toHaveCount(0);

    await sugerencia.click();
    await expect(frame.locator('#rec2pop')).toHaveClass(/show/, {
      timeout: 15_000,
    });
    await expect(frame.locator('#rec2body')).toContainText('data-external-xss');
    const recorridoHtml = await frame.locator('#rec2body').innerHTML();
    expect(recorridoHtml).toContain('&lt;img');
    expect(recorridoHtml).not.toContain('<img data-external-xss');
    await expect(frame.locator('[data-external-xss]')).toHaveCount(0);
    await expect(
      frame
        .locator('html')
        .evaluate(
          () =>
            (window as Window & { __externalXss?: number }).__externalXss ??
            null,
        ),
    ).resolves.toBeNull();
  });

  test('no solicita ni recibe credenciales del shell', async ({ page }) => {
    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);

    await page.waitForTimeout(500);
    const parentMessages = await page.evaluate(
      () => (window as AuthProbeWindow).__callejeroAuthMessages ?? [],
    );
    const iframeMessages = await frame
      .locator('html')
      .evaluate(
        () => (window as AuthProbeWindow).__callejeroAuthMessages ?? [],
      );
    expect(parentMessages).toEqual([]);
    expect(iframeMessages).toEqual([]);

    const html = await frame
      .locator('html')
      .evaluate((element) => element.innerHTML);
    expect(html).not.toContain('tf-callejero-auth');
    expect(html).not.toContain('apiBase');
  });
});

test.describe('Callejero Alicante — recuperación cartográfica', () => {
  let escriturasProgreso: { method: string; body: unknown }[];

  test.beforeEach(async ({ page }) => {
    escriturasProgreso = [];
    await instalarSondaAuth(page);
    await instalarMockProgresoAlicante(page, escriturasProgreso);
    await instalarTeselasAlicante(page, new Set(), []);
    await login(page, ['ALICANTE_CPBA']);
  });

  test('con clave: el fondo Esri cae a CARTO con clave y el fallo total ofrece Reintentar', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    const enFallo = new Set<string>(['arcgisonline.com']);
    await servirMapasConfigAlicante(page, 'CLAVE_ALC');
    await instalarTeselasAlicante(page, enFallo, solicitudes);

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);

    // Fondo claro Esri (por defecto) falla → respaldo CARTO light_nolabels.
    await expect(frame.locator('.tf-mapa-aviso:visible')).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(
        () =>
          peticionesAlHost(solicitudes, 'basemaps.cartocdn.com').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    const carto = peticionesAlHost(solicitudes, 'basemaps.cartocdn.com');
    expect(new URL(carto[0].url()).searchParams.get('key')).toBe('CLAVE_ALC');
    expect(carto[0].headers()['authorization']).toBeUndefined();

    // El respaldo también falla → "No se puede cargar el mapa" + Reintentar.
    enFallo.add('basemaps.cartocdn.com');
    await frame.locator('.leaflet-control-zoom-in').click();
    await expect(frame.locator('.tf-mapa-error:visible')).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      frame.locator('.tf-mapa-error:visible .tf-mapa-reintentar'),
    ).toBeVisible();

    // Reintento explícito con proveedores restablecidos.
    const antes = peticionesAlHost(solicitudes, 'arcgisonline.com').length;
    enFallo.clear();
    await frame.locator('.tf-mapa-error:visible .tf-mapa-reintentar').click();
    await expect(frame.locator('.tf-mapa-error:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect
      .poll(
        () => peticionesAlHost(solicitudes, 'arcgisonline.com').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(antes);
  });

  test('una tesela fallida aislada no dispara el respaldo', async ({ page }) => {
    const solicitudes: Request[] = [];
    let fallosRestantes = 1;
    await servirMapasConfigAlicante(page, 'CLAVE_ALC');
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (['localhost', '127.0.0.1'].includes(url.hostname)) {
        await route.fallback();
        return;
      }
      if (!url.hostname.endsWith('arcgisonline.com')) {
        await route.fallback();
        return;
      }
      solicitudes.push(route.request());
      if (fallosRestantes > 0) {
        fallosRestantes -= 1;
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        headers: {
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
      },
        body: PIXEL_PNG,
      });
    });

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    await page.waitForTimeout(2_000);
    await expect(frame.locator('.tf-mapa-aviso:visible')).toHaveCount(0);
    expect(peticionesAlHost(solicitudes, 'basemaps.cartocdn.com')).toHaveLength(
      0,
    );
  });

  test('sin clave no se solicita CARTO y el fallo del fondo pide Reintentar', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    await servirMapasConfigAlicante(page, null);
    await instalarTeselasAlicante(
      page,
      new Set(['arcgisonline.com']),
      solicitudes,
    );

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    await expect(frame.locator('.tf-mapa-error:visible')).toBeVisible({
      timeout: 15_000,
    });
    expect(peticionesAlHost(solicitudes, 'basemaps.cartocdn.com')).toHaveLength(
      0,
    );
  });

  test('el examen en mudo con clave usa CARTO light_nolabels y no Esri Light Gray', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    await servirMapasConfigAlicante(page, 'CLAVE_ALC');
    await instalarTeselasAlicante(page, new Set(), solicitudes);

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    await expect
      .poll(
        () => peticionesConPath(solicitudes, 'World_Light_Gray_Base').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    const lgAntes = peticionesConPath(
      solicitudes,
      'World_Light_Gray_Base',
    ).length;

    await frame.locator('#tab2Qz').click();
    await activarMudoExamen(frame);
    await frame.locator('#qzBtnStart').click();
    await expect(frame.locator('#qzpop')).toHaveClass(/show/, {
      timeout: 15_000,
    });

    await expect
      .poll(
        () => peticionesAlHost(solicitudes, 'basemaps.cartocdn.com').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    const carto = peticionesAlHost(solicitudes, 'basemaps.cartocdn.com');
    expect(carto[0].url()).toContain('light_nolabels');
    expect(new URL(carto[0].url()).searchParams.get('key')).toBe('CLAVE_ALC');
    // Tras arrancar el examen, Esri Light Gray deja de pedir teselas nuevas.
    await expect
      .poll(async () => {
        const antes = peticionesConPath(
          solicitudes,
          'World_Light_Gray_Base',
        ).length;
        await page.waitForTimeout(400);
        return (
          peticionesConPath(solicitudes, 'World_Light_Gray_Base').length - antes
        );
      }, { timeout: 10_000 })
      .toBe(0);
    expect(lgAntes).toBeGreaterThan(0);
    await expect(frame.locator('.tf-mapa-aviso:visible')).toHaveCount(0);
  });

  test('el examen en mudo sin clave usa PNOA y nunca CARTO ni Esri Light Gray', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    await servirMapasConfigAlicante(page, null);
    await instalarTeselasAlicante(page, new Set(), solicitudes);

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    await expect
      .poll(
        () => peticionesConPath(solicitudes, 'World_Light_Gray_Base').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    await frame.locator('#tab2Qz').click();
    await activarMudoExamen(frame);
    await frame.locator('#qzBtnStart').click();
    await expect(frame.locator('#qzpop')).toHaveClass(/show/, {
      timeout: 15_000,
    });

    await expect
      .poll(() => peticionesAlHost(solicitudes, 'ign.es').length, {
        timeout: 15_000,
      })
      .toBeGreaterThan(0);
    expect(peticionesAlHost(solicitudes, 'basemaps.cartocdn.com')).toHaveLength(
      0,
    );
    // Tras arrancar el examen, Esri Light Gray deja de pedir teselas nuevas.
    await expect
      .poll(async () => {
        const antes = peticionesConPath(
          solicitudes,
          'World_Light_Gray_Base',
        ).length;
        await page.waitForTimeout(400);
        return (
          peticionesConPath(solicitudes, 'World_Light_Gray_Base').length - antes
        );
      }, { timeout: 10_000 })
      .toBe(0);
  });

  test('"Mapa mudo · claro" sin clave usa PNOA y nunca Esri Light Gray ni CARTO', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    await servirMapasConfigAlicante(page, null);
    await instalarTeselasAlicante(page, new Set(), solicitudes);

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    // La etiqueta ya no atribuye el fondo mudo a Esri.
    await expect(
      frame.locator('label', { hasText: 'Mapa mudo · claro (Esri)' }),
    ).toHaveCount(0);
    await expect
      .poll(
        () => peticionesConPath(solicitudes, 'World_Light_Gray_Base').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    await esperarMapaAlicanteAsentado(frame, page, solicitudes);
    const lgAntes = peticionesConPath(
      solicitudes,
      'World_Light_Gray_Base',
    ).length;

    await seleccionarBaseAlicante(frame, 'Mapa mudo · claro');
    await expect
      .poll(() => peticionesAlHost(solicitudes, 'ign.es').length, {
        timeout: 15_000,
      })
      .toBeGreaterThan(0);
    expect(peticionesAlHost(solicitudes, 'basemaps.cartocdn.com')).toHaveLength(
      0,
    );
    await esperarMapaAlicanteAsentado(frame, page, solicitudes);
    expect(
      peticionesConPath(solicitudes, 'World_Light_Gray_Base').length,
    ).toBe(lgAntes);

    // La transición es efectiva: un zoom controlado pide PNOA y no reabre Esri.
    const pnoaAntes = peticionesAlHost(solicitudes, 'ign.es').length;
    await frame.locator('.leaflet-control-zoom-in').click();
    await expect
      .poll(() => peticionesAlHost(solicitudes, 'ign.es').length, {
        timeout: 15_000,
      })
      .toBeGreaterThan(pnoaAntes);
    await esperarMapaAlicanteAsentado(frame, page, solicitudes);
    expect(
      peticionesConPath(solicitudes, 'World_Light_Gray_Base').length,
    ).toBe(lgAntes);
  });

  test('Esri Topo a zoom 19: el respaldo OpenTopo limita el nativo a 17 y Reintentar restaura', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    let fallarTopo = false;
    let fallarTodo = false;
    const erroresPagina: string[] = [];
    page.on('pageerror', (err) => erroresPagina.push(err.message));
    await servirMapasConfigAlicante(page, null);
    await page.route('**/*', async (route) => {
      const host = new URL(route.request().url()).hostname;
      if (['localhost', '127.0.0.1'].includes(host)) {
        await route.fallback();
        return;
      }
      const esEsri = host.endsWith('arcgisonline.com');
      const esOpenTopo = host.endsWith('opentopomap.org');
      if (!esEsri && !esOpenTopo) {
        await route.fallback();
        return;
      }
      solicitudes.push(route.request());
      if ((esEsri && fallarTopo) || ((esEsri || esOpenTopo) && fallarTodo)) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        headers: {
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
      },
        body: PIXEL_PNG,
      });
    });

    await page.goto('/app/callejero/alicante', {
      waitUntil: 'domcontentloaded',
    });
    const frame = await iframeAlicante(page);
    await seleccionarBaseAlicante(frame, 'Relieve (Esri Topo)');
    await subirZoomAlMaximo(frame);
    await expect
      .poll(
        () =>
          Math.max(
            0,
            ...peticionesConPath(solicitudes, 'World_Topo_Map').map(
              zoomDeAlicante,
            ),
          ),
        { timeout: 15_000 },
      )
      .toBe(19);
    await esperarMapaAlicanteAsentado(frame, page, solicitudes);

    // Esri Topo empieza a fallar → el zoom-out fuerza teselas nuevas y entra
    // el respaldo OpenTopoMap (nativo 17). Se espera al estado asentado antes
    // de volver a subir para no encadenar zooms durante una animación.
    fallarTopo = true;
    await frame.locator('.leaflet-control-zoom-out').click();
    await esperarMapaAlicanteAsentado(frame, page, solicitudes);
    await expect(frame.locator('.tf-mapa-aviso:visible')).toBeVisible({
      timeout: 15_000,
    });

    // El respaldo no recorta el zoom visual: con OpenTopo activo se vuelve a
    // 19, aunque sus teselas nativas se limiten a 17.
    await frame.locator('.leaflet-control-zoom-in').click();
    await esperarMapaAlicanteAsentado(frame, page, solicitudes);
    await expect
      .poll(() => frame.locator('#mapa').evaluate(() => mapa.getZoom()))
      .toBe(19);
    await expect
      .poll(() => frame.locator('#mapa').evaluate(() => mapa.getMaxZoom()))
      .toBe(19);
    await expect(frame.locator('.tf-mapa-aviso:visible')).toBeVisible();

    await expect
      .poll(
        () => peticionesAlHost(solicitudes, 'tile.opentopomap.org').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    const zoomsOtm = peticionesAlHost(
      solicitudes,
      'tile.opentopomap.org',
    ).map(zoomDeAlicante);
    expect(Math.max(...zoomsOtm)).toBeLessThanOrEqual(17);
    expect(zoomsOtm).not.toContain(19);

    // Fallo total primario+respaldo → Reintentar restaura Esri Topo a zoom 19.
    // Dos pasos: 19→18 reutiliza las teselas z17 ya cargadas y 18→17 pide las
    // nuevas del nivel nativo, que al fallar agotan el respaldo.
    fallarTodo = true;
    await frame.locator('.leaflet-control-zoom-out').click();
    await esperarMapaAlicanteAsentado(frame, page, solicitudes);
    await frame.locator('.leaflet-control-zoom-out').click();
    await expect(frame.locator('.tf-mapa-error:visible')).toBeVisible({
      timeout: 15_000,
    });
    fallarTopo = false;
    fallarTodo = false;
    const antesDeReintentar = solicitudes.length;
    await frame.locator('.tf-mapa-error:visible .tf-mapa-reintentar').click();
    await expect(frame.locator('.tf-mapa-error:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await subirZoomAlMaximo(frame);
    await expect
      .poll(
        () =>
          Math.max(
            0,
            ...peticionesConPath(
              solicitudes.slice(antesDeReintentar),
              'World_Topo_Map',
            ).map(zoomDeAlicante),
          ),
        { timeout: 15_000 },
      )
      .toBe(19);
    expect(erroresPagina).toEqual([]);
  });

  test('el examen mudo con CARTO caído recupera en PNOA y muestra el aviso sin error', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    const erroresPagina: string[] = [];
    page.on('pageerror', (err) => erroresPagina.push(err.message));
    await servirMapasConfigAlicante(page, 'CLAVE_ALC');
    await instalarTeselasAlicante(
      page,
      new Set(['basemaps.cartocdn.com']),
      solicitudes,
    );

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    await frame.locator('#tab2Qz').click();
    await activarMudoExamen(frame);
    await frame.locator('#qzBtnStart').click();
    await expect(frame.locator('#qzpop')).toHaveClass(/show/, {
      timeout: 15_000,
    });

    // El primario mudo (CARTO light_nolabels) cae por completo → respaldo PNOA.
    await expect(frame.locator('.tf-mapa-aviso:visible')).toBeVisible({
      timeout: 15_000,
    });
    await expect(frame.locator('.tf-mapa-aviso:visible')).toContainText(
      'respaldo',
    );
    await expect
      .poll(() => peticionesAlHost(solicitudes, 'ign.es').length, {
        timeout: 15_000,
      })
      .toBeGreaterThan(0);

    // Regresión: PNOA se pide SIEMPRE con un `tilematrix` entero. El `flyTo` del
    // examen hace que `map.getZoom()` sea fraccional; un `redraw` sin redondear
    // pedía `tilematrix=8.9999…`, el servidor respondía con algo no-imagen y el
    // navegador lo bloqueaba (ORB) → 25 falsos tileerror agotaban el respaldo.
    const ign = peticionesAlHost(solicitudes, 'ign.es');
    for (const request of ign) {
      const tilematrix = new URL(request.url()).searchParams.get('tilematrix');
      expect(tilematrix).not.toBeNull();
      expect(Number.isInteger(Number(tilematrix))).toBe(true);
    }

    // Se ve PNOA completo y NO aparece el cuadro de error.
    await expect
      .poll(
        () =>
          frame
            .locator('#mapa img.leaflet-tile-loaded')
            .evaluateAll(
              (images) =>
                images.filter((img) => {
                  try {
                    return new URL(img.src).hostname.endsWith('ign.es');
                  } catch {
                    return false;
                  }
                }).length,
            ),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    await expect(frame.locator('.tf-mapa-error:visible')).toHaveCount(0);
    expect(erroresPagina).toEqual([]);
  });

  test('tras recuperar en PNOA, el fallo del respaldo ofrece Reintentar y restaura CARTO', async ({
    page,
  }) => {
    const solicitudes: Request[] = [];
    let fallarCarto = true;
    let fallarPnoa = false;
    await servirMapasConfigAlicante(page, 'CLAVE_ALC');
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (['localhost', '127.0.0.1'].includes(url.hostname)) {
        await route.fallback();
        return;
      }
      const esCarto =
        url.hostname === 'basemaps.cartocdn.com' ||
        url.hostname.endsWith('.basemaps.cartocdn.com');
      const esIgn =
        url.hostname === 'www.ign.es' || url.hostname.endsWith('.ign.es');
      if (!esCarto && !esIgn) {
        await route.fallback();
        return;
      }
      solicitudes.push(route.request());
      if ((esCarto && fallarCarto) || (esIgn && fallarPnoa)) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        headers: {
          'access-control-allow-origin': '*',
          'cache-control': 'no-store',
        },
        body: PIXEL_PNG,
      });
    });

    await page.goto('/app/callejero/alicante');
    const frame = await iframeAlicante(page);
    await frame.locator('#tab2Qz').click();
    await activarMudoExamen(frame);
    await frame.locator('#qzBtnStart').click();
    await expect(frame.locator('#qzpop')).toHaveClass(/show/, {
      timeout: 15_000,
    });

    // Primero CARTO cae → respaldo PNOA operativo con aviso.
    await expect(frame.locator('.tf-mapa-aviso:visible')).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(() => peticionesAlHost(solicitudes, 'www.ign.es').length, {
        timeout: 15_000,
      })
      .toBeGreaterThan(0);

    // Ahora el respaldo PNOA también falla: tres fallos reales → Reintentar.
    fallarPnoa = true;
    for (let i = 0; i < 5; i += 1) {
      await frame.locator('.leaflet-control-zoom-out').click();
      await page.waitForTimeout(250);
    }
    await expect(frame.locator('.tf-mapa-error:visible')).toBeVisible({
      timeout: 15_000,
    });
    await expect(frame.locator('.tf-mapa-aviso:visible')).toHaveCount(0);
    await expect(
      frame.locator('.tf-mapa-error:visible .tf-mapa-reintentar'),
    ).toBeVisible();

    // Reintentar restaura el primario CARTO (ya operativo) y oculta el error.
    const antes = peticionesAlHost(solicitudes, 'basemaps.cartocdn.com').length;
    fallarCarto = false;
    fallarPnoa = false;
    await frame.locator('.tf-mapa-error:visible .tf-mapa-reintentar').click();
    await expect(frame.locator('.tf-mapa-error:visible')).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect
      .poll(
        () => peticionesAlHost(solicitudes, 'basemaps.cartocdn.com').length,
        { timeout: 15_000 },
      )
      .toBeGreaterThan(antes);
  });
});
