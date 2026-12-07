jest.mock('./previa-librillos-pdf.component-worker', () => ({
  crearWorkerPdf: jest.fn(),
}));
import { solicitudPaginaPdf } from './librillo-pdf-proveedor';
import { ambitoBorrador } from '../estudio-borradores';

describe('Proveedor PDF de estudio', () => {
  it('acota los argumentos antes de hacer trabajo en PDF.js', () => {
    const args = { op: 'pdf-pagina', pagina: 1, escala: 1.5, rotacion: 90 };
    expect(solicitudPaginaPdf(args, 2)).toEqual({
      pagina: 1,
      escala: 1.5,
      rotacion: 90,
    });
    for (const extra of [
      { pagina: 0 },
      { pagina: 3 },
      { pagina: 1.5 },
      { escala: 0.49 },
      { escala: 3.01 },
      { escala: Infinity },
      { rotacion: 45 },
      { op: 'pdf-cuaderno' },
    ])
      expect(solicitudPaginaPdf({ ...args, ...extra }, 2)).toBeNull();
  });

  it('separa los prefijos de borrador PDF, R12 y actor sin anidar rangos IndexedDB', () => {
    const recurso = { tipo: 'librillo', documentoId: 46 } as const;
    const r12 = ambitoBorrador(1, false, recurso, 'r12');
    const pdf = ambitoBorrador(1, false, recurso, 'pdf');
    expect(r12).toBe(ambitoBorrador(1, false, recurso));
    expect(pdf.startsWith(r12)).toBe(false);
    expect(r12.startsWith(pdf)).toBe(false);
    expect(pdf).not.toBe(ambitoBorrador(1, true, recurso, 'pdf'));
    expect(pdf).not.toBe(ambitoBorrador(2, false, recurso, 'pdf'));
  });
});
