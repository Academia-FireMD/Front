import type { PartePdf } from './previa/librillo-pdf-api.service';

export interface CuadernoPdfAnterior {
  revision: string;
  generacion: number;
  paginas: number;
}

export interface CuadernoPdfAnteriorDetalle extends CuadernoPdfAnterior {
  partes: PartePdf[];
}

export interface BorradorPdfLocal {
  revision: string;
  datos: { generacion: number; partes: unknown[] };
}

export function esRevisionPdf(revision: string): boolean {
  return /^[a-f0-9]{64}$/.test(revision);
}

// Solo lectura: las revisiones que no coinciden también se conservan, sin
// trasladar geometría a otra edición ni cambiar el CAS del cuaderno actual.
export function leerBorradoresPdfClasicos(
  storage: Storage,
  usuarioId: number,
  documentoId: number,
): BorradorPdfLocal[] {
  const prefijo = `librillo-pdf:${usuarioId}:${documentoId}:`;
  const sufijo = ':borradores';
  const copias: BorradorPdfLocal[] = [];
  for (let i = 0; i < storage.length; i++) {
    const clave = storage.key(i);
    if (!clave?.startsWith(prefijo) || !clave.endsWith(sufijo)) continue;
    const revision = clave.slice(prefijo.length, -sufijo.length);
    if (!esRevisionPdf(revision)) continue;
    try {
      const datos = JSON.parse(storage.getItem(clave) ?? 'null');
      if (
        datos &&
        Number.isSafeInteger(datos.generacion) &&
        datos.generacion >= 0 &&
        Array.isArray(datos.partes) &&
        datos.partes.length
      )
        copias.push({ revision, datos });
    } catch {
      // Un borrador dañado sigue intacto; no impide consultar los demás.
    }
  }
  return copias.sort((a, b) => a.revision.localeCompare(b.revision));
}

export function notasCuadernoPdf(partes: readonly unknown[]): string[] {
  return partes.flatMap((parte) => {
    if (!parte || typeof parte !== 'object' || !('valor' in parte)) return [];
    const { valor } = parte;
    if (!valor || typeof valor !== 'object' || !('nota' in valor)) return [];
    if (typeof valor.nota !== 'string' || !valor.nota.trim()) return [];
    return [
      'pagina' in parte && Number.isSafeInteger(parte.pagina)
        ? `Página ${parte.pagina}: ${valor.nota}`
        : valor.nota,
    ];
  });
}
