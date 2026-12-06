import { expect, Locator, Page } from '@playwright/test';

/** Compara colores resueltos, aceptando hex, rgb y la paleta de marca del fixture. */
export async function comprobarSuperficieNocturna(page: Page, superficie: Locator, token = '--surface-card') {
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-campus-theme', 'dark');
  const color = await page.evaluate((variable) => {
    const muestra = document.createElement('span');
    muestra.style.backgroundColor = `var(${variable})`;
    document.body.appendChild(muestra);
    const resultado = getComputedStyle(muestra).backgroundColor;
    muestra.remove();
    return resultado;
  }, token);
  await expect(superficie).toHaveCSS('background-color', color);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-campus-theme', 'light');
}
