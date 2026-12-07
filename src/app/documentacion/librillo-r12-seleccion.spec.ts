import { DocumentoR12 } from './librillo-r12-editor.service';
import {
  incidenciasEditoriales,
  localizarEditorial,
  objetivoValido,
  posicionValida,
  referenciaSeleccion,
  seleccionValida,
} from './librillo-r12-seleccion';

const original: DocumentoR12 = {
  id: 'qa',
  titulo: 'QA',
  hojas: [
    {
      tit: '1',
      bloques: [
        ['p', 'uno uno uno'],
        ['p', 'otro'],
      ],
      test: [{ q: '?', o: ['a', 'b'], ok: 0, ev: ['uno'] }],
      cards: [],
      sub: [[2, 'otro', 1]],
    },
    { tit: '2', bloques: [['p', 'segundo']], test: [], cards: [], sub: [] },
  ],
};

describe('selección editorial R12', () => {
  it('valida índices fuente y rechaza objetivos, posiciones o selecciones fuera de la revisión', () => {
    expect(objetivoValido(original, { hoja: 0, tipo: 'test', indice: 0 })).toBe(
      true,
    );
    for (const valor of [
      { hoja: 1, tipo: 'test', indice: 0 },
      { hoja: 0, tipo: 'test', indice: 1 },
      { hoja: '0', tipo: 'test', indice: 0 },
      { hoja: 0, tipo: 'constructor', indice: 0 },
    ])
      expect(objetivoValido(original, valor)).toBe(false);
    expect(posicionValida(original, { hoja: 0, desplazamiento: -40 })).toBe(
      true,
    );
    expect(posicionValida(original, { hoja: 2, desplazamiento: 0 })).toBe(
      false,
    );
    expect(
      posicionValida(original, { hoja: 0, desplazamiento: Infinity }),
    ).toBe(false);
    expect(
      seleccionValida(original, { hoja: 0, bloque: 0, inicio: 0, fin: 99 }),
    ).toBe(false);
  });

  it('conserva el bloque y primera/última aparición exacta, rechaza la aparición intermedia', () => {
    const seleccion = { hoja: 0, bloque: 0, inicio: 0, fin: 3 };
    expect(referenciaSeleccion(original, seleccion)).toEqual(['uno', 0, false]);
    expect(
      referenciaSeleccion(original, { ...seleccion, inicio: 8, fin: 11 }),
    ).toEqual(['uno', 0, true]);
    expect(
      referenciaSeleccion(original, { ...seleccion, inicio: 4, fin: 7 }),
    ).toBeNull();
    expect(localizarEditorial(original.hojas[0], ['otro', 0])).toBeNull();
  });

  it('señala referencias afectadas y permite resolverlas sin modificar estructura ni otras hojas', () => {
    const doc: DocumentoR12 = JSON.parse(JSON.stringify(original));
    doc.hojas[0].bloques[0][1] = 'cambio';
    doc.hojas[0].bloques[1][1] = 'otro uno';
    expect(incidenciasEditoriales(doc, original)).toEqual([
      expect.objectContaining({ hoja: 0, tipo: 'test', indice: 0 }),
    ]);
    doc.hojas[0].test[0].ev = [['uno', 1, false]];
    expect(incidenciasEditoriales(doc, original)).toEqual([]);
    expect(doc.hojas[1]).toEqual(original.hojas[1]);
  });
});
