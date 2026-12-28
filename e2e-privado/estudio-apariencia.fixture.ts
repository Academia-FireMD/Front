import { join } from 'node:path';
import type { Page } from '@playwright/test';

export async function cambiarApariencia(page: Page, tema: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: tema });
}

export async function capturarApariencia(page: Page, nombre: string) {
  const carpeta = process.env['ESTUDIO_QA_CAPTURAS'];
  if (carpeta)
    await page.screenshot({
      path: join(carpeta, nombre + '.png'),
      animations: 'disabled',
    });
}
