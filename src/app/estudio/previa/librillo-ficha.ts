import type { MetadataEstudioV2 } from '../estudio-api.service';
import type { ResumenR12 } from '../estudio-resumen-r12';
import type { DocumentoTemario } from '../../shared/models/documentacion.model';

export interface ConteoLibrillo {
  hojas: number;
  preguntas: number;
  tarjetas: number;
  datos: number;
}

/** Documento preparado por Raúl: su Librillo es la hoja, tenga o no PDF. */
export function esPreparado(
  documento: Pick<DocumentoTemario, 'librillo'>,
): boolean {
  return documento.librillo?.edicion === 'R12';
}

export function pdfDisponible(
  documento: Pick<DocumentoTemario, 'fileName' | 'url' | 'isDownloadable'>,
): boolean {
  // La extensión de la URL se conserva como metadato de archivos antiguos.
  // Las descargas y la lectura siempre usan el ID autorizado del árbol.
  const nombre = documento.fileName?.trim() || documento.url;
  return documento.isDownloadable && /\.pdf(?:$|[?#])/i.test(nombre ?? '');
}

export function seAbreEnLibrillo(
  documento: Pick<
    DocumentoTemario,
    'fileName' | 'url' | 'isDownloadable' | 'librillo'
  >,
  librillosActivos: boolean,
): boolean {
  return (
    (librillosActivos && esPreparado(documento)) || pdfDisponible(documento)
  );
}

export function conteoDesdeMetadata(
  metadata:
    | Partial<Pick<MetadataEstudioV2, 'material' | 'paginas' | 'hojas'>>
    | null
    | undefined,
): ConteoLibrillo | null {
  const items = metadata?.material?.items;
  if (!Array.isArray(items)) return null;
  let preguntas = 0;
  let tarjetas = 0;
  let datos = 0;
  let hojaMaxima = 0;
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (item.tipo === 'test') preguntas++;
    else if (item.tipo === 'cards') tarjetas++;
    else if (item.tipo === 'datos') datos++;
    const anclas = item.anclas;
    if (!Array.isArray(anclas)) continue;
    for (const ancla of anclas) {
      if (
        ancla &&
        typeof ancla === 'object' &&
        typeof ancla.hoja === 'number' &&
        Number.isSafeInteger(ancla.hoja) &&
        ancla.hoja > hojaMaxima
      )
        hojaMaxima = ancla.hoja;
    }
  }
  const declaradas = [metadata?.hojas, metadata?.paginas].find(
    (n): n is number =>
      typeof n === 'number' && Number.isSafeInteger(n) && n > 0,
  );
  const hojas = declaradas ?? hojaMaxima;
  if (!hojas && !preguntas && !tarjetas && !datos) return null;
  return { hojas, preguntas, tarjetas, datos };
}

function plural(cantidad: number, singular: string, plural: string) {
  return `${cantidad} ${cantidad === 1 ? singular : plural}`;
}

export function textoConteo(conteo: ConteoLibrillo): string {
  return [
    plural(conteo.hojas, 'hoja', 'hojas'),
    plural(conteo.preguntas, 'pregunta', 'preguntas'),
    plural(conteo.tarjetas, 'tarjeta', 'tarjetas'),
    plural(conteo.datos, 'dato', 'datos'),
  ].join(' · ');
}

export function etiquetaAccion(
  resumen: Pick<ResumenR12, 'hoja' | 'contestadas'> | null | undefined,
): 'Continuar' | 'Empezar' {
  return resumen && (resumen.contestadas > 0 || resumen.hoja > 1)
    ? 'Continuar'
    : 'Empezar';
}
