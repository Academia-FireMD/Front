import {
  ambitoBorrador,
  BorradorReiniciado,
  database,
  modificarBorradores,
} from './estudio-borradores';

export interface ResumenR12 {
  hoja: number;
  hojas: number;
  contestadas: number;
  preguntas: number;
}

const CLAVE = 'r12:resumen';

export function validarResumenR12(value: unknown): ResumenR12 | null {
  if (!value || typeof value !== 'object') return null;
  const { hoja, hojas, contestadas, preguntas } = value as ResumenR12;
  if (
    ![hoja, hojas, contestadas, preguntas].every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000,
    ) ||
    !hojas ||
    hoja < 1 ||
    hoja > hojas ||
    contestadas > preguntas
  )
    return null;
  return { hoja, hojas, contestadas, preguntas };
}

export async function escribirResumenR12(
  ambito: string,
  revision: string,
  marca: string | null,
  value: unknown,
): Promise<void> {
  const datos = validarResumenR12(value);
  if (!datos) throw new Error('Resumen inválido');
  let cambio = false;
  try {
    await modificarBorradores(ambito, marca, (store) => {
      const contenido = store.get(ambito + 'r12:contenido');
      contenido.onsuccess = () => {
        if (contenido.result !== revision) {
          cambio = true;
          store.transaction.abort();
          return;
        }
        store.put(JSON.stringify({ revision, marca, datos }), ambito + CLAVE);
      };
    });
  } catch (error) {
    if (cambio) throw new BorradorReiniciado();
    throw error;
  }
}

export async function invalidarResumenR12(
  ambito: string,
  revision: string,
): Promise<void> {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('borradores', 'readwrite');
    const store = tx.objectStore('borradores');
    const req = store.get(ambito + 'r12:contenido');
    req.onsuccess = () => {
      if (req.result === revision) store.delete(ambito + CLAVE);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function leerResumenesR12(
  usuarioId: number,
  impersonando: boolean,
  documentos: number[],
): Promise<Record<number, ResumenR12>> {
  const candidatos = new Map<number, ResumenR12[]>();
  if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0 || !documentos.length)
    return {};
  try {
    const db = await database();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('borradores');
      const store = tx.objectStore('borradores');
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve();
      for (const documentoId of new Set(documentos)) {
        if (!Number.isSafeInteger(documentoId) || documentoId <= 0) continue;
        const recurso = { tipo: 'librillo' as const, documentoId };
        // R12 y el original PDF guardan su progreso en ámbitos distintos. El
        // índice compacto de ambos permite mostrar «Continuar» sin abrir el
        // lector y conserva lo hecho al alternar entre representaciones.
        for (const scope of [
          ambitoBorrador(usuarioId, impersonando, recurso),
          ambitoBorrador(usuarioId, impersonando, recurso, 'pdf'),
        ]) {
          // Son tres claves pequeñas, nunca las partes/progreso o imágenes.
          const req = store.get(scope + CLAVE);
          const revision = store.get(scope + 'r12:contenido');
          const marca = store.get(scope + 'reinicio');
          marca.onsuccess = () => {
            try {
              const envoltura = JSON.parse(req.result);
              const resumen = validarResumenR12(envoltura.datos);
              if (
                resumen &&
                envoltura.revision === revision.result &&
                envoltura.marca === (marca.result ?? null)
              ) {
                const lista = candidatos.get(documentoId) ?? [];
                lista.push(resumen);
                candidatos.set(documentoId, lista);
              }
            } catch {
              /* No hay índice local de este documento. */
            }
          };
        }
      }
    });
  } catch {
    return {};
  }
  const resultado: Record<number, ResumenR12> = {};
  for (const [documentoId, lista] of candidatos) {
    resultado[documentoId] = lista.reduce((mejor, actual) =>
      actual.contestadas > mejor.contestadas ||
      (actual.contestadas === mejor.contestadas && actual.hoja > mejor.hoja)
        ? actual
        : mejor,
    );
  }
  return resultado;
}
