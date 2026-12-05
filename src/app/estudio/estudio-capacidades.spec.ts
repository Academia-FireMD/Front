import {
  CapacidadesEstudioR12,
  mensajeDeInstancia,
} from './estudio-capacidades';
import { validarResumenR12 } from './estudio-resumen-r12';
import { validarGlobalR12 } from './estudio-borradores';

describe('capacidades delimitadas del R12', () => {
  const frame = {} as Window;
  const mensaje = (origin: string, source: Window, data: unknown) =>
    ({ origin, source, data }) as MessageEvent;
  it('rechaza emisor, origen e instancia incorrectos', () => {
    expect(
      mensajeDeInstancia(
        mensaje('null', frame, { instance: 'actual' }),
        frame,
        'actual',
      ),
    ).toBe(true);
    expect(
      mensajeDeInstancia(
        mensaje(location.origin, frame, { instance: 'actual' }),
        frame,
        'actual',
      ),
    ).toBe(false);
    expect(
      mensajeDeInstancia(
        mensaje('null', {} as Window, { instance: 'actual' }),
        frame,
        'actual',
      ),
    ).toBe(false);
    expect(
      mensajeDeInstancia(
        mensaje('null', frame, { instance: 'anterior' }),
        frame,
        'actual',
      ),
    ).toBe(false);
    expect(
      mensajeDeInstancia(mensaje('null', frame, null), frame, 'actual'),
    ).toBe(false);
  });

  it('valida el índice compacto y no persiste datos ajenos al resumen', () => {
    const datos = { hoja: 2, hojas: 4, contestadas: 1, preguntas: 10 };
    expect(validarResumenR12({ ...datos, html: 'privado' })).toEqual(datos);
    for (const invalido of [
      { ...datos, hoja: 0 },
      { ...datos, hoja: 5 },
      { ...datos, contestadas: 11 },
      { ...datos, preguntas: '10' },
      { ...datos, hojas: Infinity },
    ])
      expect(validarResumenR12(invalido)).toBeNull();
  });

  it('solo acepta preferencias compartibles fechadas y excluye códigos y resultados', () => {
    const alias = {
      alias: 'ana.p',
      comp: [{ a: 'luis.p', src: 'alias' }],
      at: 4,
    };
    expect(
      validarGlobalR12(
        'soc',
        JSON.stringify({ ...alias, pub: true, res: [1] }),
      ),
    ).toEqual({ at: 4, raw: JSON.stringify(alias) });
    expect(
      validarGlobalR12(
        'soc',
        JSON.stringify({ ...alias, comp: [{ a: 'luis.p', src: 'cod' }] }),
      ),
    ).toBeNull();
    expect(validarGlobalR12('exam', '{"d":"","at":4}')).not.toBeNull();
    expect(validarGlobalR12('exam', '{"d":"mañana","at":4}')).toBeNull();
    expect(validarGlobalR12('exam', '{"d":"2027-01-01","at":"4"}')).toBeNull();
  });

  it('no abre diálogos ante operaciones no válidas ni permite un ámbito cerrado', async () => {
    const listener = jest.fn();
    const cap = new CapacidadesEstudioR12(() => true, listener);
    await expect(cap.ejecutar({ op: 'pegar-texto' })).rejects.toThrow();
    await expect(
      cap.ejecutar({ op: 'copiar-texto', texto: [] }),
    ).rejects.toThrow();
    await expect(
      cap.ejecutar({ op: 'voz-iniciar', token: 0 }),
    ).rejects.toThrow();
    await expect(
      cap.ejecutar({
        op: 'descargar-png',
        nombre: '../../archivo.png',
        blob: new Blob(['malicioso'], { type: 'image/png' }),
      }),
    ).rejects.toThrow();
    expect(document.querySelector('dialog')).toBeNull();
    cap.cerrar();
    await expect(cap.ejecutar({ op: 'pegar-imagen' })).rejects.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });
});
