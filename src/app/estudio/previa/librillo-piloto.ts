import type { MetadataEstudioV2 } from '../estudio-api.service';
import type { ResumenR12 } from '../estudio-resumen-r12';

/**
 * Pilotos de tableta de Alicante. La lista solo identifica documento y tema;
 * las cifras, la disponibilidad de PDF y el progreso salen siempre de la
 * metadata y del estado real del alumno.
 */
export const PILOTOS_TABLET_ALICANTE: ReadonlyMap<number, number> = new Map([
  [145, 47],
  [151, 75],
  [289, 73],
]);

export interface ConteoPiloto {
  hojas: number;
  preguntas: number;
  tarjetas: number;
  datos: number;
}

export function esPilotoTablet(
  documentoId: number | string | null | undefined,
  temaId: number | string | null | undefined,
): boolean {
  if (documentoId === null || documentoId === undefined) return false;
  if (temaId === null || temaId === undefined) return false;
  const documento = Number(documentoId);
  const tema = Number(temaId);
  return (
    Number.isSafeInteger(documento) &&
    Number.isSafeInteger(tema) &&
    PILOTOS_TABLET_ALICANTE.get(documento) === tema
  );
}

export function conteoPilotoDesdeMetadata(
  metadata:
    | Partial<Pick<MetadataEstudioV2, 'material' | 'paginas' | 'hojas'>>
    | null
    | undefined,
): ConteoPiloto | null {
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

export function textoConteoPiloto(conteo: ConteoPiloto): string {
  return [
    plural(conteo.hojas, 'hoja', 'hojas'),
    plural(conteo.preguntas, 'pregunta', 'preguntas'),
    plural(conteo.tarjetas, 'tarjeta', 'tarjetas'),
    plural(conteo.datos, 'dato', 'datos'),
  ].join(' · ');
}

export function etiquetaAccionPiloto(
  resumen: Pick<ResumenR12, 'hoja' | 'contestadas'> | null | undefined,
): 'Continuar' | 'Empezar' {
  return resumen && (resumen.contestadas > 0 || resumen.hoja > 1)
    ? 'Continuar'
    : 'Empezar';
}
