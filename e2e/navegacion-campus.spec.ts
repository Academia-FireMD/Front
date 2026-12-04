import { expect, test } from '@playwright/test';
import {
  setupAppShellStubs,
  setupAuthInterceptors,
} from './helpers/interceptors.helper';

test('un enlace privado vuelve al destino exacto después de identificarse', async ({
  page,
}) => {
  await setupAppShellStubs(page);
  await setupAuthInterceptors(page, {
    email: 'alumno@test.com',
    rol: 'ALUMNO',
  });
  const peticionesPerfil: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/user/profile')
      peticionesPerfil.push(request.method());
  });
  const destino = '/app/profile?origen=prueba#detalle';
  await page.goto(destino);
  await expect(page.getByRole('button', { name: 'Acceder' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('returnUrl')).toBe(destino);
  expect(peticionesPerfil).toEqual([]);
  await page.locator('input[formControlName="email"]').fill('alumno@test.com');
  await page.locator('app-password-input input').fill('test1234');
  await page.getByRole('button', { name: 'Acceder' }).click();
  await expect(page).toHaveURL(
    (url) => url.pathname + url.search + url.hash === destino,
  );
});

for (const ruta of [
  '/no-existe',
  '/app/no-existe',
  '/app/test/alumno/no-existe',
  '/auth/no-existe',
]) {
  test('ofrece una salida desde ' + ruta, async ({ page }) => {
    await setupAppShellStubs(page);
    await page.goto(ruta);
    await expect(
      page.getByRole('heading', { name: 'Página no encontrada' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Iniciar sesión' }).click();
    await expect(page.getByRole('button', { name: 'Acceder' })).toBeVisible();
  });
}

test('un perfil rechazado al entrar en otra sección permite cambiar de cuenta', async ({
  page,
}) => {
  await setupAppShellStubs(page);
  const claims = Buffer.from(
    JSON.stringify({ sub: 1, rol: 'ALUMNO', exp: 9_999_999_999 }),
  ).toString('base64url');
  await page.addInitScript(
    (token) => sessionStorage.setItem('authToken', token),
    'x.' + claims + '.x',
  );
  await page.route('**/user/profile', (route) =>
    route.fulfill({ status: 403, json: { message: 'Acceso denegado' } }),
  );
  await page.goto('/app/cursos');
  await expect(
    page.getByRole('heading', { name: 'No tienes acceso a esta sección' }),
  ).toBeVisible();
  expect(await page.evaluate(() => !!sessionStorage.getItem('authToken'))).toBe(
    true,
  );
  await page.getByRole('button', { name: 'Cambiar de cuenta' }).click();
  await expect(page.getByRole('button', { name: 'Acceder' })).toBeVisible();
});
