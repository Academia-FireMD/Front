import { test, expect } from '@playwright/test';
import { loginAsAlumnoMock } from './helpers/auth.helper';
import { setupSimulacroInterceptors } from './helpers/interceptors.helper';
import examen from './fixtures/examen.json';

for (const [width, height] of [[820,1180],[1180,820],[390,844],[1440,900]]) {
  test('CPBA · ficha y entrega sin soluciones anticipadas ' + width, async ({page},info) => {
    await page.setViewportSize({width,height});
    await loginAsAlumnoMock(page);
    await setupSimulacroInterceptors(page);
    const ruta = '/simulacros/realizar-simulacro/5';
    await page.goto(ruta);
    await expect(page.getByTestId('examen-title')).toBeVisible();
    await page.screenshot({path:info.outputPath('antes.png'),fullPage:true});
    const cpba = {estado:'ESPERA',apertura:'2026-12-28T06:00:00Z',cierre:'2026-12-30T20:00:00Z',testId:42};
    await page.clock.setFixedTime(new Date('2026-12-17T10:00:00Z'));
    await page.route('**/examenes/simulacro/5', route=>route.fulfill({ json:{...examen,id:5,titulo:'Simulacro CPBA · Alicante',descripcion:null,woocommerceSku:'CPBA-SIMULACRO-GRATIS-2026',cpba} }));
    await page.reload();
    await expect(page.getByText('Inscripción confirmada',{exact:true})).toBeVisible();
    await expect(page.getByTestId('cpba-comenzar-btn')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath('espera.png'),fullPage:true});
    cpba.estado='DISPONIBLE';
    await page.clock.setFixedTime(new Date('2026-12-30T19:45:00Z'));
    await page.reload();
    await expect(page.getByTestId('cpba-aviso-tramo-final')).toContainText('00:15:00');
    await page.getByTestId('cpba-comenzar-btn').click();
    await expect(page.getByText('Sí, comenzar',{exact:true})).toBeVisible();
    await page.screenshot({path:info.outputPath('confirmacion.png'),fullPage:true});
    cpba.estado='ENTREGADO';
    await page.reload();
    await expect(page.getByTestId('cpba-comprobante-entrega')).toBeVisible();
    await expect(page.getByTestId('cpba-ver-resultados-btn')).toHaveCount(0);
  });
}
