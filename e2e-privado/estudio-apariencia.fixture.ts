import { join } from 'node:path';
import type { Page } from '@playwright/test';

const colores = {
  light: [
    '#f4f6f8',
    '#ffffff',
    '#f4f6f8',
    '#1f2429',
    '#5f6875',
    '#d9dde2',
    '#bb292a',
  ],
  dark: [
    '#14171d',
    '#1c2028',
    '#252a34',
    '#f0f2f5',
    '#b1bac8',
    '#3d4553',
    '#e28788',
  ],
};

export async function cambiarApariencia(page: Page, tema: 'light' | 'dark') {
  await page.evaluate(
    ({ tema, colores }) => {
      const raiz = document.documentElement;
      const tokens = [
        '--surface-ground',
        '--surface-card',
        '--surface-100',
        '--text-color',
        '--text-color-secondary',
        '--surface-border',
        '--campus-accent',
      ];
      tokens.forEach((token, i) => raiz.style.setProperty(token, colores[i]));
      raiz.dataset.campusTheme = tema;
      window.dispatchEvent(new Event('campus-appearance-change'));
    },
    { tema, colores: colores[tema] },
  );
}

export async function capturarApariencia(page: Page, nombre: string) {
  const carpeta = process.env['ESTUDIO_QA_CAPTURAS'];
  if (carpeta)
    await page.screenshot({
      path: join(carpeta, nombre + '.png'),
      animations: 'disabled',
    });
}
