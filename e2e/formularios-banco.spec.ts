import { expect, test, type Page } from '@playwright/test';
import admin from './fixtures/user-admin.json';
import { loginAsRoleMock } from './helpers/auth.helper';

type Banco = 'preguntas' | 'flashcards';
const tema = {
  id: 8,
  numero: 8,
  descripcion: 'Comunicaciones',
  modulo: { id: 1, nombre: 'General', relevancia: [] },
};
const registro = (id: number) => ({
  id,
  identificador: 'QA-' + id,
  descripcion: 'Enunciado **' + id + '**',
  solucion: 'Solución ' + id,
  respuestas: ['Alfa', 'Beta', 'Gamma', 'Delta'],
  respuestaCorrectaIndex: 2,
  temaId: tema.id,
  dificultad: 'INTERMEDIO',
  relevancia: [],
  ReporteFallo: [],
  generadoPorIA: false,
});
const tamaños = [
  [1180, 820],
  [820, 1180],
  [390, 844],
  [1440, 900],
] as const;

async function simular(p: Page, baseURL: string, banco: Banco, oscuro = false) {
  const origen = new URL(baseURL).origin;
  const fila = new Map<number, Record<string, unknown>>([
    [1, registro(1)],
    [2, registro(2)],
  ]);
  const guardados: Record<string, unknown>[] = [];
  await p.context().route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origen) return route.continue();
    if (url.hostname !== 'localhost' || url.port !== '3000')
      return route.abort();
    if (url.pathname === '/tema/get-temas')
      return route.fulfill({ json: [tema] });
    if (
      url.pathname ===
      '/' +
        banco +
        '/update-' +
        (banco === 'preguntas' ? 'pregunta' : 'flashcard')
    ) {
      const payload = route.request().postDataJSON();
      guardados.push(payload);
      const id = payload.id ?? 3;
      const actualizado = { ...registro(id), ...payload, id };
      fila.set(id, actualizado);
      return route.fulfill({ json: actualizado });
    }
    if (url.pathname === '/' + banco + '/next/QA-1')
      return route.fulfill({ json: fila.get(2) });
    const id = /^\/(preguntas|flashcards)\/(\d+)$/.exec(url.pathname);
    if (id && id[1] === banco && fila.has(Number(id[2]))) {
      return route.fulfill({ json: fila.get(Number(id[2])) });
    }
    return route.fulfill({ json: [] });
  });
  await loginAsRoleMock(p, {
    rol: 'ADMIN',
    userFixture: oscuro ? { ...admin, aparienciaCampus: 'dark' } : admin,
  });
  return guardados;
}

for (const banco of ['preguntas', 'flashcards'] as const) {
  test(
    'El editor del banco resulta legible en modo oscuro: ' + banco,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 1180, height: 820 });
      await simular(page, baseURL!, banco, true);
      await page.goto('/app/test/' + banco + '/1');
      await expect(page.locator('html')).toHaveAttribute(
        'data-campus-theme',
        'dark',
      );
      await expect(markdown(page, 'editor-enunciado')).toContainText(
        'Enunciado **1**',
      );
      await expect(markdown(page, 'editor')).toContainText('Solución 1');
      const tinta = await page.evaluate(() => {
        const muestra = document.createElement('span');
        muestra.style.color = 'var(--text-color)';
        document.body.append(muestra);
        const color = getComputedStyle(muestra).color;
        muestra.remove();
        return color;
      });
      for (const id of ['editor-enunciado', 'editor']) {
        await expect(markdown(page, id)).toHaveCSS('color', tinta);
        await expect(
          page
            .locator(
              '#' +
                id +
                ' .toastui-editor-md-preview .toastui-editor-contents p',
            )
            .first(),
        ).toHaveCSS('color', tinta);
      }
      if (banco === 'preguntas') {
        await expect(page.locator('.respuestas-list label').first()).toHaveCSS(
          'color',
          tinta,
        );
        await expect(page.locator('.accion-respuesta').first()).toHaveCSS(
          'color',
          tinta,
        );
      }
    },
  );
}

function markdown(p: Page, id: string) {
  return p.locator('#' + id + ' .toastui-editor-md-container .ProseMirror');
}

for (const [width, height] of tamaños) {
  test(
    'Banco pregunta: editar, reindexar, navegar, crear (' +
      width +
      'x' +
      height +
      ')',
    async ({ page, baseURL }, info) => {
      await page.setViewportSize({ width, height });
      const guardados = await simular(page, baseURL!, 'preguntas');
      await page.goto('/app/test/preguntas/1');
      const enunciado = markdown(page, 'editor-enunciado');
      const solucion = markdown(page, 'editor');
      await expect(enunciado).toContainText('Enunciado **1**');
      await expect(solucion).toContainText('Solución 1');
      await expect(page.locator('app-tema-select')).toBeVisible();
      await expect(page.locator('app-dificultad-dropdown')).toBeVisible();
      await expect(
        page.getByRole('radio', { name: 'Opción c correcta' }),
      ).toBeChecked();
      await page.screenshot({ path: info.outputPath('pregunta-inicial.png') });
      await page.locator('.respuesta-lectura').first().dblclick();
      await page.getByLabel('Opción a', { exact: true }).fill('Alfa editada');
      await page.getByRole('radio', { name: 'Opción c correcta' }).check();
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(page.locator('.respuesta-lectura').first()).toHaveText(
        'Alfa editada',
      );
      expect(guardados).toHaveLength(0);
      await page.getByRole('button', { name: 'Eliminar opción a' }).click();
      await expect(
        page.getByRole('radio', { name: 'Opción b correcta' }),
      ).toBeChecked();
      await page.getByRole('button', { name: 'Eliminar opción b' }).click();
      await expect(page.locator('.respuesta-correcta')).toHaveCount(0);
      await page.getByRole('button', { name: 'Actualizar pregunta' }).click();
      expect(guardados).toHaveLength(0);
      await page.getByRole('radio', { name: 'Opción b correcta' }).check();
      await enunciado.fill('Pregunta actualizada');
      await solucion.fill('Explicación revisada');
      await page.getByRole('button', { name: 'Actualizar pregunta' }).click();
      await expect.poll(() => guardados.length).toBe(1);
      expect(guardados[0]).toMatchObject({
        id: 1,
        descripcion: 'Pregunta actualizada',
        solucion: 'Explicación revisada',
        respuestas: ['Beta', 'Delta'],
        respuestaCorrectaIndex: 1,
        temaId: 8,
      });
      await expect(enunciado).toContainText('Pregunta actualizada');
      await page
        .locator('p-button')
        .filter({ has: page.locator('.pi-angle-right') })
        .click();
      await expect(page).toHaveURL(/\/preguntas\/2$/);
      await expect(enunciado).toContainText('Enunciado **2**');
      await expect(
        page.getByRole('radio', { name: 'Opción c correcta' }),
      ).toBeChecked();
      await page.goto('/app/test/preguntas/new');
      await expect(enunciado).toBeVisible();
      await enunciado.fill('Pregunta nueva');
      await solucion.fill('Respuesta nueva');
      await page.getByLabel('Opción a', { exact: true }).fill('Correcta');
      await page.getByLabel('Opción b', { exact: true }).fill('Incorrecta');
      await page.getByRole('radio', { name: 'Opción a correcta' }).check();
      await page.getByText('Crear otra', { exact: true }).click();
      await page.getByRole('button', { name: 'Crear pregunta' }).click();
      await expect.poll(() => guardados.length).toBe(2);
      expect(guardados[1]).toMatchObject({
        descripcion: 'Pregunta nueva',
        solucion: 'Respuesta nueva',
        respuestas: ['Correcta', 'Incorrecta', null, null],
        respuestaCorrectaIndex: 0,
      });
      await expect(page).toHaveURL(/\/preguntas\/new$/);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    },
  );

  test(
    'Banco flashcard: editar y crear (' + width + 'x' + height + ')',
    async ({ page, baseURL }, info) => {
      await page.setViewportSize({ width, height });
      const guardados = await simular(page, baseURL!, 'flashcards');
      await page.goto('/app/test/flashcards/1');
      const enunciado = markdown(page, 'editor-enunciado');
      const solucion = markdown(page, 'editor');
      await expect(enunciado).toContainText('Enunciado **1**');
      await expect(solucion).toContainText('Solución 1');
      await page.screenshot({ path: info.outputPath('flashcard-inicial.png') });
      await enunciado.fill('Anverso actualizado');
      await solucion.fill('Reverso actualizado');
      await page.getByRole('button', { name: 'Actualizar Flashcard' }).click();
      await expect.poll(() => guardados.length).toBe(1);
      expect(guardados[0]).toMatchObject({
        id: 1,
        descripcion: 'Anverso actualizado',
        solucion: 'Reverso actualizado',
        temaId: 8,
      });
      await page.goto('/app/test/flashcards/new');
      await expect(enunciado).toBeVisible();
      await enunciado.fill('Anverso nuevo');
      await solucion.fill('Reverso nuevo');
      await page.getByText('Crear otra', { exact: true }).click();
      await page.getByRole('button', { name: 'Crear Flashcard' }).click();
      await expect.poll(() => guardados.length).toBe(2);
      expect(guardados[1]).toMatchObject({
        descripcion: 'Anverso nuevo',
        solucion: 'Reverso nuevo',
      });
      await expect(page).toHaveURL(/\/flashcards\/new$/);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    },
  );
}
