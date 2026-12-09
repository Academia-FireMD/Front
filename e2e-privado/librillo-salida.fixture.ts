import type { FrameLocator, Page } from '@playwright/test';

// El mismo nombre accesible identifica el logo del motor o el logo nativo de
// reserva. El ámbito elegido por cada prueba evita aceptar dos salidas.
export function salidaCampus(superficie: Page | FrameLocator) {
  return superficie.getByRole('button', {
    name: 'Técnika Fire — Volver al campus',
    exact: true,
  });
}
