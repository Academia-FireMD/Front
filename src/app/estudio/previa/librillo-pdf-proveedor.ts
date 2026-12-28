import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFWorker,
  RenderTask,
} from 'pdfjs-dist';
import { coordenadasPdf } from './librillo-pdf-coordenadas';
import { RectanguloPdf } from './librillo-pdf-api.service';
import { crearWorkerPdf } from './previa-librillos-pdf.component-worker';
import { registro } from '../estudio-operaciones';

export interface SolicitudPaginaPdf {
  pagina: number;
  escala: number;
  rotacion: number;
}

export interface ImagenPaginaPdf {
  pagina: number;
  revision: string;
  ancho: number;
  alto: number;
  // Giro guardado en el PDF. La imagen va sin él, como las anotaciones.
  giro: number;
  imagen: Blob;
  textos: { texto: string; rectangulo: RectanguloPdf }[];
}

export function solicitudPaginaPdf(
  args: unknown,
  total: number,
): SolicitudPaginaPdf | null {
  if (!registro(args) || args['op'] !== 'pdf-pagina') return null;
  const { pagina, escala, rotacion } = args;
  if (
    typeof pagina !== 'number' ||
    !Number.isSafeInteger(pagina) ||
    pagina < 1 ||
    pagina > total ||
    typeof escala !== 'number' ||
    !Number.isFinite(escala) ||
    escala < 0.5 ||
    escala > 3 ||
    typeof rotacion !== 'number' ||
    ![0, 90, 180, 270].includes(rotacion)
  )
    return null;
  return { pagina, escala, rotacion };
}

interface Pendiente {
  cancelada: boolean;
  tarea?: RenderTask;
  promesa?: Promise<ImagenPaginaPdf>;
}

// Un documento y una revisión autorizados por instancia. Nunca se pasa el PDF
// completo al sandbox; sólo se renderizan las páginas pedidas por el motor.
export class ProveedorPdfLibrillo {
  private worker?: Worker;
  private procesador?: PDFWorker;
  private carga?: PDFDocumentLoadingTask;
  private pdf?: PDFDocumentProxy;
  private cerrado = false;
  private cache = new Map<string, ImagenPaginaPdf>();
  private pendientes = new Map<string, Pendiente>();

  constructor(
    readonly revision: string,
    private readonly vigente: () => boolean,
  ) {}
  get paginas() {
    return this.pdf?.numPages ?? 0;
  }

  async abrir(archivo: Blob) {
    const [libreria, datos] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs') as Promise<
        typeof import('pdfjs-dist')
      >,
      archivo.arrayBuffer(),
    ]);
    this.comprobar();
    this.worker = crearWorkerPdf();
    this.procesador = libreria.PDFWorker.create({ port: this.worker });
    this.carga = libreria.getDocument({
      data: new Uint8Array(datos),
      worker: this.procesador,
      useWasm: false,
    });
    const pdf = await this.carga.promise;
    this.comprobar();
    this.pdf = pdf;
  }

  private comprobar(p?: Pendiente) {
    if (this.cerrado || p?.cancelada || !this.vigente())
      throw new Error('cancelled');
  }

  pagina(args: SolicitudPaginaPdf): Promise<ImagenPaginaPdf> {
    this.comprobar();
    const key = [args.pagina, args.escala, args.rotacion].join(':');
    const anterior = this.cache.get(key);
    if (anterior) {
      this.cache.delete(key);
      this.cache.set(key, anterior);
      return Promise.resolve(anterior);
    }
    const duplicada = this.pendientes.get(key)?.promesa;
    if (duplicada) return duplicada;
    // Ventana visible y vecinas; solicitudes desplazadas no retienen canvases.
    if (this.pendientes.size >= 3) {
      const primer = this.pendientes.entries().next().value;
      if (primer) {
        primer[1].cancelada = true;
        primer[1].tarea?.cancel();
        this.pendientes.delete(primer[0]);
      }
    }
    const pendiente: Pendiente = { cancelada: false };
    this.pendientes.set(key, pendiente);
    pendiente.promesa = this.render(args, pendiente)
      .then((resultado) => {
        this.comprobar(pendiente);
        this.cache.set(key, resultado);
        while (this.cache.size > 5) {
          const vieja = this.cache.keys().next().value;
          if (vieja !== undefined) this.cache.delete(vieja);
        }
        return resultado;
      })
      .finally(() => {
        if (this.pendientes.get(key) === pendiente) this.pendientes.delete(key);
      });
    return pendiente.promesa;
  }

  private async render(
    { pagina, escala, rotacion }: SolicitudPaginaPdf,
    pendiente: Pendiente,
  ): Promise<ImagenPaginaPdf> {
    if (!this.pdf) throw new Error('unavailable');
    const hoja = await this.pdf.getPage(pagina);
    this.comprobar(pendiente);
    // Rotación absoluta para que marcos y textos canónicos compartan la misma
    // transformación. Limita también PDFs con páginas de dimensiones atípicas.
    const original = hoja.getViewport({ scale: escala, rotation: rotacion });
    const factor = Math.min(
      1,
      4096 / Math.max(original.width, original.height),
      Math.sqrt(12000000 / (original.width * original.height)),
    );
    const viewport = hoja.getViewport({
      scale: escala * factor,
      rotation: rotacion,
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    try {
      pendiente.tarea = hoja.render({ canvas, viewport });
      const [contenido] = await Promise.all([
        hoja.getTextContent(),
        pendiente.tarea.promise,
      ]);
      this.comprobar(pendiente);
      const base = hoja.getViewport({ scale: 1, rotation: 0 });
      const { aPantalla } = coordenadasPdf(base, hoja.view);
      // Coordenadas de texto en el CropBox sin rotación. Las cuatro esquinas
      // incluyen texto vertical y transformaciones oblicuas.
      const [x0, y0, x1, y1] = hoja.view;
      const textos: ImagenPaginaPdf['textos'] = [];
      for (const item of contenido.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const [a, b, c, d, x, y] = item.transform;
        const l = Math.hypot(a, b),
          h = Math.hypot(c, d);
        if (!(l > 0 && h > 0 && item.width > 0 && item.height > 0)) continue;
        const ascent = contenido.styles[item.fontName]?.ascent ?? 0.8;
        const ancho = item.width,
          alto = item.height;
        const ux = a / l,
          uy = b / l,
          vx = c / h,
          vy = d / h;
        const puntos = [0, ancho]
          .flatMap((t) =>
            [alto * (ascent - 1), alto * ascent].map((v) => ({
              x: (x + ux * t + vx * v - x0) / (x1 - x0),
              y: (y1 - y - uy * t - vy * v) / (y1 - y0),
            })),
          )
          .map(aPantalla);
        const minX = Math.min(...puntos.map((p) => p.x)),
          maxX = Math.max(...puntos.map((p) => p.x));
        const minY = Math.min(...puntos.map((p) => p.y)),
          maxY = Math.max(...puntos.map((p) => p.y));
        if (maxX > minX && maxY > minY)
          textos.push({
            texto: item.str,
            rectangulo: {
              x: minX,
              y: minY,
              ancho: maxX - minX,
              alto: maxY - minY,
            },
          });
      }
      const imagen = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('unavailable'))),
          'image/png',
        ),
      );
      this.comprobar(pendiente);
      return {
        pagina,
        revision: this.revision,
        ancho: viewport.width,
        alto: viewport.height,
        giro: hoja.rotate,
        imagen,
        textos,
      };
    } finally {
      pendiente.tarea?.cancel();
      canvas.width = canvas.height = 0;
    }
  }

  cerrar() {
    this.cerrado = true;
    for (const p of this.pendientes.values()) {
      p.cancelada = true;
      p.tarea?.cancel();
    }
    this.pendientes.clear();
    this.cache.clear();
    const carga = this.carga;
    const procesador = this.procesador;
    const worker = this.worker;
    this.carga = undefined;
    this.procesador = undefined;
    this.worker = undefined;
    if (carga)
      void carga
        .destroy()
        .catch(() => {})
        .finally(() => {
          procesador?.destroy();
          worker?.terminate();
        });
    else {
      procesador?.destroy();
      worker?.terminate();
    }
    this.pdf = undefined;
  }
}
