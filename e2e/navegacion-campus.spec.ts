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
