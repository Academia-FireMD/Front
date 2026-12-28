import {
  conteoDesdeMetadata,
  esPreparado,
  etiquetaAccion,
  seAbreEnLibrillo,
  textoConteo,
} from './librillo-ficha';

describe('Ficha del Librillo', () => {
  it('reconoce como preparado cualquier documento con edición R12', () => {
    expect(esPreparado({ librillo: { edicion: 'R12', titulo: 'A' } })).toBe(
      true,
    );
    expect(esPreparado({ librillo: { edicion: 'R07', titulo: 'A' } })).toBe(
      false,
    );
    expect(esPreparado({ librillo: null })).toBe(false);
    expect(esPreparado({})).toBe(false);
  });

  it('abre en el Librillo los PDF autorizados y los preparados', () => {
    const pdf = { fileName: 'a.pdf', url: '', isDownloadable: true };
    const preparado = {
      fileName: null,
      url: '',
      isDownloadable: false,
      librillo: { edicion: 'R12', titulo: 'A' },
    };
    expect(seAbreEnLibrillo(pdf, false)).toBe(true);
    expect(seAbreEnLibrillo({ ...pdf, isDownloadable: false }, true)).toBe(
      false,
    );
    expect(seAbreEnLibrillo({ ...pdf, fileName: 'a.docx' }, true)).toBe(false);
    expect(seAbreEnLibrillo(preparado, true)).toBe(true);
    expect(seAbreEnLibrillo(preparado, false)).toBe(false);
  });

  it('calcula las cifras reales desde la metadata, sin leerlas de una tabla fija', () => {
    expect(
      conteoDesdeMetadata({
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
      conteoDesdeMetadata({
        material: {
          items: [
            { tipo: 'test', anclas: [{ formato: 'r12', hoja: 50 }] },
            { tipo: 'cards' },
          ],
        },
      }),
    ).toEqual({ hojas: 50, preguntas: 1, tarjetas: 1, datos: 0 });
    expect(conteoDesdeMetadata({})).toBeNull();
    expect(conteoDesdeMetadata(null)).toBeNull();
  });

  it('presenta cifras y Continuar o Empezar según el progreso guardado', () => {
    expect(
      textoConteo({
        hojas: 11,
        preguntas: 98,
        tarjetas: 41,
        datos: 26,
      }),
    ).toBe('11 hojas · 98 preguntas · 41 tarjetas · 26 datos');
    expect(
      textoConteo({
        hojas: 1,
        preguntas: 1,
        tarjetas: 1,
        datos: 1,
      }),
    ).toBe('1 hoja · 1 pregunta · 1 tarjeta · 1 dato');
    expect(etiquetaAccion(null)).toBe('Empezar');
    expect(etiquetaAccion({ hoja: 1, contestadas: 0 })).toBe('Empezar');
    expect(etiquetaAccion({ hoja: 1, contestadas: 1 })).toBe('Continuar');
    expect(etiquetaAccion({ hoja: 3, contestadas: 0 })).toBe('Continuar');
  });
});
