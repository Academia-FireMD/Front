import {
  conteoPilotoDesdeMetadata,
  esPilotoTablet,
  etiquetaAccionPiloto,
  textoConteoPiloto,
} from './librillo-piloto';

describe('Piloto de tableta del Librillo', () => {
  it('limita el piloto a los tres documentos y temas de Alicante', () => {
    expect(esPilotoTablet(145, 47)).toBe(true);
    expect(esPilotoTablet(151, 75)).toBe(true);
    expect(esPilotoTablet(289, 73)).toBe(true);
    expect(esPilotoTablet(145, 75)).toBe(false);
    expect(esPilotoTablet(146, 47)).toBe(false);
    expect(esPilotoTablet(null, 47)).toBe(false);
    expect(esPilotoTablet(145, undefined)).toBe(false);
  });

  it('calcula las cifras reales desde la metadata, sin leerlas de una tabla fija', () => {
    expect(
      conteoPilotoDesdeMetadata({
        paginas: 19,
        material: {
          items: [
            { tipo: 'test', anclas: [{ formato: 'r12', hoja: 2 }] },
            { tipo: 'cards', anclas: [{ formato: 'r12', hoja: 2 }] },
            { tipo: 'datos', anclas: [{ formato: 'r12', hoja: 1 }] },
            { tipo: 'test', anclas: [{ formato: 'r12', hoja: 1 }] },
          ],
        },
      }),
    ).toEqual({ hojas: 19, preguntas: 2, tarjetas: 1, datos: 1 });
    expect(
      conteoPilotoDesdeMetadata({
        material: {
          items: [
            { tipo: 'test', anclas: [{ formato: 'r12', hoja: 50 }] },
            { tipo: 'cards' },
          ],
        },
      }),
    ).toEqual({ hojas: 50, preguntas: 1, tarjetas: 1, datos: 0 });
    expect(conteoPilotoDesdeMetadata({})).toBeNull();
    expect(conteoPilotoDesdeMetadata(null)).toBeNull();
  });

  it('presenta cifras y Continuar o Empezar según el progreso guardado', () => {
    expect(
      textoConteoPiloto({
        hojas: 11,
        preguntas: 98,
        tarjetas: 41,
        datos: 26,
      }),
    ).toBe('11 hojas · 98 preguntas · 41 tarjetas · 26 datos');
    expect(
      textoConteoPiloto({
        hojas: 1,
        preguntas: 1,
        tarjetas: 1,
        datos: 1,
      }),
    ).toBe('1 hoja · 1 pregunta · 1 tarjeta · 1 dato');
    expect(etiquetaAccionPiloto(null)).toBe('Empezar');
    expect(etiquetaAccionPiloto({ hoja: 1, contestadas: 0 })).toBe('Empezar');
    expect(etiquetaAccionPiloto({ hoja: 1, contestadas: 1 })).toBe('Continuar');
    expect(etiquetaAccionPiloto({ hoja: 3, contestadas: 0 })).toBe('Continuar');
  });
});
