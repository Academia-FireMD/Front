// Las capacidades privileged se ejecutan en el campus, nunca en el marco opaco.
// Cada operación sensible requiere confirmación con un gesto real del usuario.
export type AvisoVoz = {
  token: number;
  estado?: string;
  razon?: string;
  parcial?: string;
  final?: string;
};

type Reconocimiento = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
};

const MAX_IMG = 16 * 1024 * 1024;
const textoValido = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 2000000;
const tokenValido = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const imagenValida = (v: unknown): v is Blob =>
  v instanceof Blob &&
  v.size > 8 &&
  v.size <= MAX_IMG &&
  v.type === 'image/png';

export function mensajeDeInstancia(
  event: MessageEvent,
  frame: Window,
  instancia: string,
): event is MessageEvent<Record<string, unknown>> {
  return (
    event.origin === 'null' &&
    event.source === frame &&
    !!event.data &&
    typeof event.data === 'object' &&
    !Array.isArray(event.data) &&
    event.data.instance === instancia
  );
}

export class CapacidadesEstudioR12 {
  private reconocimiento?: Reconocimiento;
  private token?: number;
  private cancelarDialogo?: () => void;
  private muerto = false;
  private cancelVoiceTimer?: () => void;
  private finalizarVoz = false;

  constructor(
    private readonly vigente: () => boolean,
    private readonly voz: (aviso: AvisoVoz) => void,
  ) {}

  cerrar() {
    this.muerto = true;
    this.cancelarDialogo?.();
    this.pararVoz();
  }

  private util() {
    return !this.muerto && this.vigente();
  }

  private confirmar<T>(
    etiqueta: string,
    accion: () => Promise<T> | T,
    texto?: string,
  ): Promise<T> {
    if (!this.util() || this.cancelarDialogo)
      return Promise.reject(new Error('not_granted'));
    return new Promise((resolve, reject) => {
      const dialog = document.createElement('dialog');
      // Un diálogo nativo conserva la activación del usuario para las APIs del
      // navegador; las superficies y los botones son los mismos del campus.
      dialog.className = 'p-dialog p-component librillo-capacidad';
      dialog.setAttribute('aria-label', etiqueta);
      const cabecera = document.createElement('header');
      cabecera.className = 'p-dialog-header';
      const titulo = document.createElement('h2');
      titulo.className = 'p-dialog-title';
      titulo.textContent = etiqueta;
      cabecera.append(titulo);
      const contenido = document.createElement('div');
      contenido.className = 'p-dialog-content';
      const ayuda = document.createElement('p');
      ayuda.textContent =
        etiqueta === 'Iniciar dictado en español'
          ? 'El navegador necesita permiso para utilizar el micrófono y convertir lo que dictes en texto. Puedes continuar escribiendo si no lo autorizas.'
          : 'Confirma esta operación para que el navegador pueda autorizarla.';
      contenido.append(ayuda);
      const aceptar = document.createElement('button');
      aceptar.type = 'button';
      aceptar.className = 'p-button p-component';
      aceptar.textContent = etiqueta;
      const cancelar = document.createElement('button');
      cancelar.type = 'button';
      cancelar.className = 'p-button p-component p-button-outlined';
      cancelar.textContent = 'Cancelar';
      if (texto) {
        const area = document.createElement('textarea');
        area.className = 'p-inputtextarea p-inputtext p-component';
        area.value = texto;
        area.readOnly = true;
        area.setAttribute('aria-label', 'Código para copiar');
        area.rows = 6;
        contenido.append(area);
      }
      const pie = document.createElement('footer');
      pie.className = 'p-dialog-footer';
      pie.append(cancelar, aceptar);
      dialog.append(cabecera, contenido, pie);
      const foco = document.activeElement as HTMLElement | null;
      let terminado = false;
      let timer: ReturnType<typeof setTimeout>;
      const limpiar = () => {
        if (terminado) return false;
        terminado = true;
        clearTimeout(timer);
        this.cancelarDialogo = undefined;
        dialog.close();
        dialog.remove();
        if (foco?.isConnected) foco.focus();
        return true;
      };
      const abortar = () => {
        if (limpiar()) reject(new Error('not_granted'));
      };
      this.cancelarDialogo = abortar;
      cancelar.onclick = abortar;
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        abortar();
      });
      aceptar.onclick = () => {
        if (!this.util()) {
          abortar();
          return;
        }
        // Invocación sin await previo: conserva la activación transitoria.
        let resultado: Promise<T> | T;
        try {
          resultado = accion();
        } catch (e) {
          limpiar();
          reject(e);
          return;
        }
        limpiar();
        Promise.resolve(resultado).then(resolve, reject);
      };
      timer = setTimeout(abortar, 55000);
      document.body.append(dialog);
      try {
        dialog.showModal();
        aceptar.focus();
      } catch {
        abortar();
      }
    });
  }

  async ejecutar(args: unknown): Promise<unknown> {
    if (!this.util() || !args || typeof args !== 'object')
      throw new Error('unavailable');
    const { op, token, blob, nombre, texto } = args as Record<string, unknown>;
    switch (op) {
      case 'voz-iniciar': {
        if (!tokenValido(token) || this.token !== undefined)
          throw new Error('unavailable');
        this.token = token;
        try {
          return await this.confirmar('Iniciar dictado en español', () =>
            this.iniciarVoz(token),
          );
        } catch (e) {
          if (this.token === token) this.pararVoz();
          throw e;
        }
      }
      case 'voz-parar':
        if (!tokenValido(token) || this.token !== token) return null;
        if (!this.reconocimiento) this.cancelarDialogo?.();
        if (
          (args as Record<string, unknown>)['finalizar'] === true &&
          this.reconocimiento
        ) {
          try {
            this.finalizarVoz = true;
            this.reconocimiento.stop();
            return null;
          } catch {}
        }
        this.pararVoz(true);
        return null;
      case 'pegar-imagen':
        return this.confirmar('Pegar imagen', async () => {
          if (!navigator.clipboard?.read) throw new Error('unavailable');
          const items = await navigator.clipboard.read();
          if (!this.util()) throw new Error('not_granted');
          for (const item of items) {
            const tipo = item.types.find((t) =>
              /^image\/(png|jpeg|webp|gif|bmp)$/.test(t),
            );
            if (!tipo) continue;
            const imagen = await item.getType(tipo);
            if (!this.util() || imagen.size > MAX_IMG || !imagen.size)
              throw new Error('unavailable');
            return imagen;
          }
          return null;
        });
      case 'copiar-texto':
        if (!textoValido(texto)) throw new Error('unavailable');
        return this.confirmar(
          'Copiar texto',
          () => navigator.clipboard.writeText(texto),
          texto,
        );
      case 'copiar-imagen':
      case 'descargar-png':
        if (
          !imagenValida(blob) ||
          typeof nombre !== 'string' ||
          !/^[\w-]{1,100}\.png$/.test(nombre)
        )
          throw new Error('unavailable');
        // La firma PNG evita almacenar/descargar otros formatos disfrazados.
        const bytes = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
        if (!bytes.every((b, i) => b === [137, 80, 78, 71, 13, 10, 26, 10][i]))
          throw new Error('unavailable');
        return this.confirmar(
          op === 'copiar-imagen' ? 'Copiar imagen' : 'Descargar PNG',
          () => {
            if (op === 'copiar-imagen') {
              if (
                !navigator.clipboard?.write ||
                typeof ClipboardItem === 'undefined'
              )
                throw new Error('unavailable');
              return navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob }),
              ]);
            }
            const url = URL.createObjectURL(blob);
            const enlace = document.createElement('a');
            enlace.href = url;
            enlace.download = nombre;
            enlace.click();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            return undefined;
          },
        );
      default:
        throw new Error('unavailable');
    }
  }

  private iniciarVoz(token: number) {
    const w = window as unknown as {
      SpeechRecognition?: new () => Reconocimiento;
      webkitSpeechRecognition?: new () => Reconocimiento;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) throw new Error('unavailable');
    const r = new SR();
    this.reconocimiento = r;
    this.finalizarVoz = false;
    r.lang = 'es-ES';
    r.continuous = true;
    r.interimResults = true;
    const emitir = (mensaje: Omit<AvisoVoz, 'token'>) => {
      if (this.util() && this.reconocimiento === r && this.token === token)
        this.voz({ token, ...mensaje });
    };
    const terminar = (razon: string) => {
      if (this.reconocimiento !== r || this.token !== token) return;
      emitir({ estado: 'idle', razon });
      this.pararVoz();
    };
    // Safari y algunos navegadores móviles cierran una sesión después de cada
    // frase aunque continuous esté activo. Reanudar con límites, sin ampliar
    // la duración total ni la autorización inicial.
    let inicio: ReturnType<typeof setTimeout> | undefined;
    let duracion: ReturnType<typeof setTimeout> | undefined;
    let reinicios = 0;
    const iniciar = () => {
      clearTimeout(inicio);
      inicio = setTimeout(() => terminar('unavailable'), 6000);
      r.start();
    };
    this.cancelVoiceTimer = () => {
      clearTimeout(inicio);
      clearTimeout(duracion);
    };
    r.onstart = () => {
      if (this.reconocimiento !== r || this.token !== token) return;
      clearTimeout(inicio);
      duracion ??= setTimeout(() => terminar('time_limit'), 180000);
      emitir({ estado: 'listening' });
    };
    r.onresult = (e) => {
      if (this.reconocimiento !== r || this.token !== token) return;
      let parcial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i],
          t = x[0].transcript.slice(0, 10000);
        if (x.isFinal) {
          reinicios = 0;
          emitir({ final: t });
        } else parcial += t;
      }
      emitir({ parcial: parcial.slice(0, 10000) });
    };
    r.onerror = (e) =>
      terminar(
        ['not-allowed', 'service-not-allowed'].includes(e.error)
          ? 'not_granted'
          : e.error === 'language-not-supported'
            ? 'unavailable'
            : e.error === 'no-speech'
              ? 'stopped'
              : 'upstream_error',
      );
    r.onend = () => {
      if (
        this.finalizarVoz ||
        !this.util() ||
        this.reconocimiento !== r ||
        this.token !== token ||
        document.hidden ||
        reinicios >= 3
      ) {
        terminar('stopped');
        return;
      }
      reinicios++;
      try {
        iniciar();
      } catch {
        terminar('unavailable');
      }
    };
    iniciar();
    return null;
  }

  private pararVoz(notificar = false) {
    const r = this.reconocimiento,
      token = this.token;
    this.reconocimiento = undefined;
    this.token = undefined;
    this.finalizarVoz = false;
    this.cancelVoiceTimer?.();
    this.cancelVoiceTimer = undefined;
    if (r) {
      r.onstart = r.onend = r.onerror = r.onresult = null;
      try {
        r.abort();
      } catch {}
    }
    if (notificar && token !== undefined && this.util())
      this.voz({ token, estado: 'idle', razon: 'stopped' });
  }
}
