import { resumenValido } from './librillo-aprobacion.component';

describe('Resumen de aprobación editorial', () => {
  const item = {
    id: 'fixture',
    origen: 'r12',
    claveEvaluacion: 'evaluacion-1',
    tipo: 'test',
    contenido: {
      q: 'Enunciado de prueba',
      o: ['Uno', 'Dos'],
      ok: 0,
      d: 2,
      exp: 'Explicación',
      tr: false,
    },
    anclas: [{ formato: 'r12', hoja: 1, ev: [['Texto', 0, false]] }],
  };
  const cambio = (antes: unknown, despues: unknown) => ({
    id: item.id,
    antes,
    despues,
  });
  it('admite altas, modificaciones y retiradas con el detalle de ambas capas', () => {
    expect(resumenValido({ items: [cambio(null, item)], marcas: [] })).toBe(
      true,
    );
    expect(resumenValido({ items: [cambio(item, null)], marcas: [] })).toBe(
      true,
    );
    expect(
      resumenValido({
        items: [
          cambio(item, {
            ...item,
            contenido: { ...item.contenido, q: 'Otra' },
          }),
        ],
        marcas: [
          {
            id: 'marca',
            antes: null,
            despues: {
              id: 'marca',
              origen: 'documental',
              tipo: 'SUGERIDO',
              d: 1,
              color: '#ffff00',
            },
          },
        ],
      }),
    ).toBe(true);
  });
  it('impide confirmar resúmenes incompletos o no interpretables', () => {
    for (const entrada of [
      {},
      { items: [cambio(null, null)], marcas: [] },
      {
        items: [
          cambio(null, { ...item, contenido: { ...item.contenido, ok: 4 } }),
        ],
        marcas: [],
      },
      {
        items: [
          cambio(null, {
            ...item,
            anclas: [{ formato: 'r12', hoja: 0, ev: ['Texto'] }],
          }),
        ],
        marcas: [],
      },
      {
        items: [
          cambio(null, {
            ...item,
            contenido: { ...item.contenido, campoDesconocido: true },
          }),
        ],
        marcas: [],
      },
      { items: [cambio(null, item), cambio(null, item)], marcas: [] },
    ])
      expect(resumenValido(entrada)).toBe(false);
  });
});
