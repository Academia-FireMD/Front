import { expect, test } from '@playwright/test';
import examenFixture from './fixtures/examen.json';
import userAdminFixture from './fixtures/user-admin.json';
import { loginAsAdminMock } from './helpers/auth.helper';

const EXAMEN_ID = 5;

test.describe('Impugnaciones de los alumnos (Admin)', () => {
  test('llega desde el enlace del correo, anula avisando y ve el estado nuevo', async ({
    page,
  }) => {
    let anulada = false;
    let cuerpo: unknown;
    await loginAsAdminMock(page, userAdminFixture);
    await page.route(`**/examenes/${EXAMEN_ID}`, (route) =>
      route.fulfill({
        json: {
          ...examenFixture,
          id: EXAMEN_ID,
          tipoAcceso: 'LIBRE',
          testId: 10,
          test: { id: 10, testPreguntas: [] },
        },
      }),
    );
    await page.route(`**/examenes/${EXAMEN_ID}/impugnaciones`, (route) =>
      route.fulfill({
        json: {
          pendientes: anulada ? 0 : 1,
          alumnos: 12,
          preguntas: [
            {
              preguntaId: 7,
              identificador: 'TI9.018',
              descripcion: 'Enunciado impugnado',
              respuestas: ['Uno', 'Dos'],
              respuestaCorrectaIndex: 1,
              deReserva: false,
              anulada,
              estado: anulada ? 'ACEPTADA' : 'PENDIENTE',
              solicitudes: [
                {
                  id: 1,
                  motivo: 'La correcta debería ser Uno',
                  createdAt: '2026-12-28T10:00:00.000Z',
                  estado: 'PENDIENTE',
                  alumno: 'Ana Pérez',
                },
              ],
            },
          ],
        },
      }),
    );
    await page.route(
      `**/examenes/${EXAMEN_ID}/preguntas/7/impugnar`,
      (route) => {
        cuerpo = route.request().postDataJSON();
        anulada = true;
        return route.fulfill({ json: {} });
      },
    );

    await page.goto(`/app/examen/${EXAMEN_ID}#impugnaciones`);

    const bloque = page.locator('#impugnaciones');
    await expect(bloque).toBeInViewport();
    await expect(bloque).toContainText('1 pregunta por revisar');
    await expect(bloque).toContainText('La correcta debería ser Uno');

    await bloque.getByRole('button', { name: 'Anular para todos' }).click();
    await expect(page.getByTestId('aviso-impugnacion')).toContainText(
      'los 12 alumnos',
    );
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Anular pregunta' })
      .click();

    await expect(bloque).toContainText('Anulada para todos');
    await expect(
      bloque.getByRole('button', { name: 'Volver a contar' }),
    ).toBeVisible();
    expect(cuerpo).toMatchObject({ impugnada: true });
  });
});
