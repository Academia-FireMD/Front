import { expect, test } from '@playwright/test';

for (const recurso of [
  { nombre: 'Valencia', ruta: '/callejero-embed/valencia_27.html', panel: '#sidebar' },
  { nombre: 'Alicante', ruta: '/callejero-embed/alicante_16.html', panel: '#panel' },
  { nombre: 'Simulador', ruta: '/simulador-nota/index.html', panel: '.tkf' },
]) {
  test(`el contenido propio de ${recurso.nombre} sigue la paleta sin recargar`, async ({ page, baseURL }) => {
    const origen = new URL(baseURL!).origin;
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin !== origen) return route.abort();
      return route.continue();
    });
    await page.route('**/qa-contenido-embebido', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html data-campus-theme="light"><iframe title="Contenido" src="${recurso.ruta}"></iframe></html>`,
    }));
    await page.goto('/qa-contenido-embebido');
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('html')).toHaveAttribute('data-campus-theme', 'light');
    const panel = frame.locator(recurso.panel).first();
    await expect(panel).toBeAttached();
    await page.evaluate(() => {
      const root = document.documentElement;
      root.style.setProperty('--surface-ground', '#182130');
      root.style.setProperty('--surface-card', '#293648');
      root.style.setProperty('--text-color', '#f4f6fb');
      root.dataset['campusTheme'] = 'dark';
    });
    await expect(frame.locator('html')).toHaveAttribute('data-campus-theme', 'dark');
    await expect.poll(() => panel.evaluate(x => getComputedStyle(x).getPropertyValue('--embed-panel').trim())).toBe('#293648');
    if (recurso.nombre === 'Simulador') {
      await expect.poll(() => panel.evaluate(x => getComputedStyle(x).getPropertyValue('--surface').trim())).toBe('#293648');
    } else {
      await expect(panel).toHaveCSS('background-color', recurso.nombre === 'Valencia' ? 'rgb(41, 54, 72)' : 'rgb(24, 33, 48)');
    }
    await panel.evaluate(x => x.dataset['pruebaContinuidad'] = 'abierto');
    await page.evaluate(() => document.documentElement.dataset['campusTheme'] = 'light');
    await expect(frame.locator('html')).toHaveAttribute('data-campus-theme', 'light');
    await expect(panel).toHaveAttribute('data-prueba-continuidad', 'abierto');
  });
}
