import { ambitoBorrador, database } from './estudio-borradores';
import { leerResumenesR12 } from './estudio-resumen-r12';

jest.mock('./estudio-borradores', () => ({
  ...jest.requireActual('./estudio-borradores'),
  database: jest.fn(),
}));

/** Almacén mínimo: responde las lecturas en orden y luego cierra la transacción. */
function almacen(datos: Record<string, string>) {
  return {
    transaction: () => {
      const pendientes: { result: string; onsuccess?: () => void }[] = [];
      const tx = {
        oncomplete: () => undefined,
        objectStore: () => ({
          get: (clave: string) => {
            const req: (typeof pendientes)[number] = { result: datos[clave] };
            pendientes.push(req);
            return req;
          },
        }),
      };
      setTimeout(() => {
        pendientes.forEach((req) => req.onsuccess?.());
        tx.oncomplete();
      });
      return tx;
    },
  };
}

describe('Avance guardado del Librillo', () => {
  const datos: Record<string, string> = {};
  const guardar = (
    documentoId: number,
    formato: 'r12' | 'pdf',
    hoja: number,
    hojas: number,
  ) => {
    const scope = ambitoBorrador(
      7,
      false,
      { tipo: 'librillo', documentoId },
      formato,
    );
    datos[scope + 'r12:contenido'] = 'rev';
    datos[scope + 'r12:resumen'] = JSON.stringify({
      revision: 'rev',
      marca: null,
      datos: { hoja, hojas, contestadas: 0, preguntas: 0 },
    });
  };

  beforeEach(() => {
    jest.mocked(database).mockResolvedValue(almacen(datos) as never);
    for (const documentoId of [145, 21]) {
      guardar(documentoId, 'r12', 2, 19);
      guardar(documentoId, 'pdf', 5, 20);
    }
  });

  it('usa solo la hoja en los preparados y solo el PDF en los demás, sin borrar nada', async () => {
    const antes = { ...datos };
    const resumenes = await leerResumenesR12(7, false, [
      { id: 145, preparado: true },
      { id: 21, preparado: false },
    ]);
    expect(resumenes[145]).toMatchObject({ hoja: 2, hojas: 19 });
    expect(resumenes[21]).toMatchObject({ hoja: 5, hojas: 20 });
    expect(datos).toEqual(antes);
  });

  it('no inventa avance de la hoja a partir del PDF', async () => {
    for (const clave of Object.keys(datos)) delete datos[clave];
    guardar(145, 'pdf', 5, 20);
    expect(
      await leerResumenesR12(7, false, [{ id: 145, preparado: true }]),
    ).toEqual({});
  });
});
