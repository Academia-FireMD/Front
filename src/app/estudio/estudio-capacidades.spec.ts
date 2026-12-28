import { PUBLICAR_RESUMEN_R12 } from './estudio-capacidades-r12';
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

  it.each([
    ['en una hoja', 2, 3],
    ['en «Material del documento»', 19, 19],
  ])('el avance cuenta solo hojas reales: %s', (_caso, actual, hoja) => {
    const resumenR12 = jest.fn().mockResolvedValue(undefined);
    new Function(
      'S',
      'DOC',
      'TESTS',
      'window',
      PUBLICAR_RESUMEN_R12 + 'publicarResumen();',
    )(
      { hoja: actual, ans: { a: 1 } },
      { hojas: [...Array(19).fill({}), { documental: true }] },
      [{ id: 'a' }, { id: 'b' }],
      { TF_ESTUDIO: { resumenR12 } },
    );
    expect(resumenR12).toHaveBeenCalledWith({
      hoja,
      hojas: 19,
      contestadas: 1,
      preguntas: 2,
    });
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

  describe('confirmación de capacidades y dictado', () => {
    const proto = HTMLDialogElement.prototype;
    let mostrar: PropertyDescriptor | undefined;
    let cerrar: PropertyDescriptor | undefined;
    let reconocimiento: PropertyDescriptor | undefined;
    let oculto: jest.SpyInstance;

    beforeEach(() => {
      mostrar = Object.getOwnPropertyDescriptor(proto, 'showModal');
      cerrar = Object.getOwnPropertyDescriptor(proto, 'close');
      reconocimiento = Object.getOwnPropertyDescriptor(
        window,
        'SpeechRecognition',
      );
      Object.defineProperty(proto, 'showModal', {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.setAttribute('open', '');
        },
      });
      Object.defineProperty(proto, 'close', {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.removeAttribute('open');
        },
      });
      oculto = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    });
    afterEach(() => {
      if (mostrar) Object.defineProperty(proto, 'showModal', mostrar);
      else Reflect.deleteProperty(proto, 'showModal');
      if (cerrar) Object.defineProperty(proto, 'close', cerrar);
      else Reflect.deleteProperty(proto, 'close');
      if (reconocimiento)
        Object.defineProperty(window, 'SpeechRecognition', reconocimiento);
      else Reflect.deleteProperty(window, 'SpeechRecognition');
      oculto.mockRestore();
    });

    it('usa el diseño común, rechaza Escape y restaura el foco sin iniciar voz', async () => {
      const inicio = document.createElement('button');
      document.body.append(inicio);
      inicio.focus();
      const SR = jest.fn();
      Object.defineProperty(window, 'SpeechRecognition', {
        configurable: true,
        value: SR,
      });
      const cap = new CapacidadesEstudioR12(() => true, jest.fn());
      const pendiente = cap.ejecutar({ op: 'voz-iniciar', token: 1 });
      const dialogo = document.querySelector<HTMLDialogElement>(
        'dialog.librillo-capacidad',
      )!;
      expect(dialogo.getAttribute('aria-label')).toBe(
        'Iniciar dictado en español',
      );
      expect(dialogo.querySelector('.p-dialog-header')?.textContent).toContain(
        'dictado',
      );
      expect(
        dialogo.querySelectorAll('.p-dialog-footer .p-button'),
      ).toHaveLength(2);
      expect(SR).not.toHaveBeenCalled();
      dialogo.dispatchEvent(new Event('cancel', { cancelable: true }));
      await expect(pendiente).rejects.toThrow('not_granted');
      expect(document.querySelector('dialog.librillo-capacidad')).toBeNull();
      expect(document.activeElement).toBe(inicio);
      expect(SR).not.toHaveBeenCalled();
      cap.cerrar();
      inicio.remove();
    });

    it('inicia con aceptación explícita, reanuda una frase y no reinicia al detener', async () => {
      const r = {
        lang: '',
        continuous: false,
        interimResults: false,
        start: jest.fn(),
        stop: jest.fn(),
        abort: jest.fn(),
        onstart: undefined as (() => void) | undefined,
        onend: undefined as (() => void) | undefined,
      };
      Object.defineProperty(window, 'SpeechRecognition', {
        configurable: true,
        value: jest.fn(() => r),
      });
      const avisos = jest.fn();
      const cap = new CapacidadesEstudioR12(() => true, avisos);
      try {
        const pendiente = cap.ejecutar({ op: 'voz-iniciar', token: 7 });
        const boton = document.querySelector<HTMLButtonElement>(
          'dialog.librillo-capacidad .p-dialog-footer button:last-child',
        )!;
        expect(r.start).not.toHaveBeenCalled();
        boton.click();
        await pendiente;
        expect(r.lang).toBe('es-ES');
        expect(r.start).toHaveBeenCalledTimes(1);
        r.onstart?.();
        r.onend?.();
        expect(r.start).toHaveBeenCalledTimes(2);
        r.onstart?.();
        await cap.ejecutar({ op: 'voz-parar', token: 7, finalizar: true });
        expect(r.stop).toHaveBeenCalledTimes(1);
        r.onend?.();
        expect(r.start).toHaveBeenCalledTimes(2);
        expect(avisos).toHaveBeenLastCalledWith({
          token: 7,
          estado: 'idle',
          razon: 'stopped',
        });
      } finally {
        cap.cerrar();
      }
    });
  });
});
