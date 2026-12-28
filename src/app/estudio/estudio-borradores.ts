import { RecursoEstudio } from './estudio-api.service';

const STORAGE_DB = 'tf-estudio';
const TABLE = 'borradores';
const REINICIO = 'reinicio';
let opening: Promise<IDBDatabase> | undefined;

export class BorradorReiniciado extends Error {}

export interface RecuperacionR12 {
  revision: string;
  fecha: number;
  datos: Record<string, string>;
  pendiente: boolean;
}

// La primera apertura archiva el trabajo R07 sin mezclarlo con la edición
// nueva. La marca impide que una pestaña antigua escriba tras la copia.
export async function activarR12DesdeR07(
  ambito: string,
  revision: string,
  marcaAnterior: string | null,
): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE, 'readwrite');
    const store = tx.objectStore(TABLE);
    let fallo: Error | undefined;
    const datos: Record<string, string> = {};
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(fallo ?? tx.error);
    tx.onerror = () => reject(fallo ?? tx.error);
    const marca = store.get(ambito + REINICIO);
    marca.onsuccess = () => {
      if ((marca.result ?? null) !== marcaAnterior) {
        fallo = new BorradorReiniciado();
        tx.abort();
        return;
      }
      const actual = store.get(ambito + 'r12:contenido');
      actual.onsuccess = () => {
        if (actual.result !== undefined) {
          fallo = new BorradorReiniciado();
          tx.abort();
          return;
        }
        const cursor = store.openCursor(
          IDBKeyRange.bound(ambito, ambito + '\uffff'),
        );
        cursor.onsuccess = () => {
          const fila = cursor.result;
          if (fila) {
            const clave = String(fila.key).slice(ambito.length);
            if (
              /^(?:estado|sync|[ni]\d{1,20})$/.test(clave) &&
              typeof fila.value === 'string'
            )
              datos['r07:' + clave] = fila.value;
            fila.continue();
            return;
          }
          if (Object.keys(datos).length) {
            store.put(
              { revision: 'R07', fecha: Date.now(), datos, pendiente: true },
              ambito + 'recuperacion:' + crypto.randomUUID(),
            );
            let anterior: Record<string, unknown> = {};
            try {
              anterior = JSON.parse(marcaAnterior ?? '{}');
            } catch {}
            store.put(
              JSON.stringify({
                borrado: anterior['borrado'] ?? 0,
                pendiente: anterior['pendiente'] === true,
                contenido: crypto.randomUUID().slice(0, 8),
              }),
              ambito + REINICIO,
            );
          }
          store.put(revision, ambito + 'r12:contenido');
        };
      };
    };
  });
}

// Archiva y cerca la generación anterior en una sola transacción: otra pestaña
// con la revisión anterior no puede volver a escribir en el espacio activo.
export async function cambiarRevisionR12(
  ambito: string,
  anterior: string,
  revision: string,
  marcaAnterior: string | null,
): Promise<RecuperacionR12> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE, 'readwrite');
    const store = tx.objectStore(TABLE);
    let fallo: Error | undefined;
    const datos: Record<string, string> = {};
    let resultado: RecuperacionR12;
    tx.onerror = () => reject(fallo ?? tx.error);
    tx.onabort = () => reject(fallo ?? tx.error);
    tx.oncomplete = () => resolve(resultado);
    const marca = store.get(ambito + REINICIO);
    marca.onsuccess = () => {
      if ((marca.result ?? null) !== marcaAnterior) {
        fallo = new BorradorReiniciado();
        tx.abort();
        return;
      }
      const cursor = store.openCursor(
        IDBKeyRange.bound(ambito + 'r12:', ambito + 'r12:\uffff'),
      );
      cursor.onsuccess = () => {
        const fila = cursor.result;
        if (fila) {
          if (typeof fila.value === 'string')
            datos[String(fila.key).slice(ambito.length)] = fila.value;
          fila.delete();
          fila.continue();
          return;
        }
        if (datos['r12:contenido'] !== anterior) {
          fallo = new BorradorReiniciado();
          tx.abort();
          return;
        }
        // Una apertura interrumpida puede haber escrito únicamente el
        // índice compacto y la revisión. No son trabajo que recuperar.
        const hayBorrador = Object.keys(datos).some(
          (clave) =>
            !['r12:contenido', 'r12:resumen', 'r12:pendiente'].includes(
              clave,
            ) && !tipoGlobalR12(clave.slice(4)),
        );
        const pendiente = hayBorrador && datos['r12:pendiente'] !== '0';
        resultado = { revision: anterior, fecha: Date.now(), datos, pendiente };
        store.put(resultado, ambito + 'recuperacion:' + crypto.randomUUID());
        let generacion = 0;
        let reinicioPendiente = false;
        try {
          const marca = JSON.parse(marcaAnterior ?? '{}');
          generacion = marca.borrado ?? 0;
          reinicioPendiente = marca.pendiente === true;
        } catch {}
        store.put(
          JSON.stringify({
            borrado: generacion,
            pendiente: reinicioPendiente,
            contenido: crypto.randomUUID().slice(0, 8),
          }),
          ambito + REINICIO,
        );
        store.put(revision, ambito + 'r12:contenido');
      };
    };
  });
}

export async function leerRecuperacionesR12(
  ambito: string,
): Promise<RecuperacionR12[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db
      .transaction(TABLE)
      .objectStore(TABLE)
      .getAll(
        IDBKeyRange.bound(
          ambito + 'recuperacion:',
          ambito + 'recuperacion:\uffff',
        ),
      );
    req.onsuccess = () => resolve(req.result as RecuperacionR12[]);
    req.onerror = () => reject(req.error);
  });
}

export function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(STORAGE_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

function draftKey(recurso: RecursoEstudio, key: unknown): key is string {
  if (typeof key !== 'string' || key.length > 200) return false;
  return recurso.tipo === 'psico'
    ? /^(?:practice|pending|week:(?:cv|cam))$/.test(key)
    : /^(?:estado|sync|[ni]\d{1,20}|r12:[\w.:-]{1,190})$/.test(key);
}

export function ambitoBorrador(
  usuarioId: number,
  impersonando: boolean,
  recurso: RecursoEstudio,
  formato?: 'r12' | 'pdf',
): string {
  const id =
    recurso.tipo === 'psico'
      ? 'psico'
      : `${formato === 'pdf' ? 'librillo-pdf' : 'librillo'}:${recurso.documentoId}`;
  return `${usuarioId}:${Number(impersonando)}:${id}:`;
}

export function ambitoGlobalR12(
  usuarioId: number,
  impersonando: boolean,
): string {
  return `${usuarioId}:${Number(impersonando)}:r12:global:`;
}

export function tipoGlobalR12(key: unknown): 'exam' | 'soc' | null {
  if (key === 'tf-librillo:exam') return 'exam';
  if (key === 'tf-librillo:soc') return 'soc';
  return null;
}

export function validarGlobalR12(
  tipo: 'exam' | 'soc',
  raw: unknown,
): { at: number; raw: string } | null {
  if (typeof raw !== 'string' || raw.length > 10000) return null;
  try {
    const v = JSON.parse(raw);
    if (!Number.isSafeInteger(v?.at) || v.at < 0) return null;
    if (tipo === 'exam') {
      if (typeof v.d !== 'string' || !/^(?:\d{4}-\d{2}-\d{2})?$/.test(v.d))
        return null;
      return { at: v.at, raw: JSON.stringify({ d: v.d, at: v.at }) };
    }
    const alias = /^[a-z0-9][a-z0-9._-]{1,18}[a-z0-9]$/;
    if (
      typeof v.alias !== 'string' ||
      (v.alias !== '' && !alias.test(v.alias)) ||
      !Array.isArray(v.comp) ||
      v.comp.length > 40 ||
      !v.comp.every(
        (c: any) =>
          typeof c?.a === 'string' &&
          alias.test(c.a) &&
          ['alias', 'demo'].includes(c.src),
      )
    )
      return null;
    return {
      at: v.at,
      raw: JSON.stringify({
        alias: v.alias,
        comp: v.comp.map((c: any) => ({ a: c.a, src: c.src })),
        at: v.at,
      }),
    };
  } catch {
    return null;
  }
}

export async function leerGlobalesR12(
  ambito: string,
): Promise<Record<string, string>> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE);
    const valores: Record<string, string> = {};
    for (const tipo of ['exam', 'soc'] as const) {
      const req = tx.objectStore(TABLE).get(ambito + tipo);
      req.onsuccess = () => {
        const v = validarGlobalR12(tipo, req.result);
        if (v) valores['r12:tf-librillo:' + tipo] = v.raw;
      };
    }
    tx.oncomplete = () => resolve(valores);
    tx.onabort = () => reject(tx.error);
  });
}

export async function escribirGlobalR12(
  ambito: string,
  tipo: 'exam' | 'soc',
  raw: unknown,
): Promise<string> {
  const v = validarGlobalR12(tipo, raw);
  if (!v) throw new Error('Preferencia inválida');
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE, 'readwrite');
    const store = tx.objectStore(TABLE);
    let final = v.raw;
    const req = store.get(ambito + tipo);
    req.onsuccess = () => {
      const anterior = validarGlobalR12(tipo, req.result);
      if (!anterior || anterior.at < v.at) store.put(v.raw, ambito + tipo);
      else final = anterior.raw;
    };
    tx.oncomplete = () => resolve(final);
    tx.onabort = () => reject(tx.error);
  });
}

export async function leerBorradores(
  ambito: string,
  recurso: RecursoEstudio,
): Promise<Record<string, string>> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const values: Record<string, string> = Object.create(null);
    const range = IDBKeyRange.bound(ambito, `${ambito}\uffff`);
    const request = db.transaction(TABLE).objectStore(TABLE).openCursor(range);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(values);
        return;
      }
      const key = String(cursor.key).slice(ambito.length);
      if (
        (draftKey(recurso, key) ||
          (recurso.tipo === 'librillo' && key === REINICIO)) &&
        typeof cursor.value === 'string'
      )
        values[key] = cursor.value;
      cursor.continue();
    };
  });
}

export async function escribirBorrador(
  ambito: string,
  recurso: RecursoEstudio,
  key: unknown,
  value: unknown,
  reinicio?: unknown,
  pendienteR12?: unknown,
): Promise<void> {
  const marca = esMarcaAnterior(reinicio) ? reinicio : undefined;
  if (
    !draftKey(recurso, key) ||
    (value !== null &&
      (typeof value !== 'string' ||
        value.length >
          (typeof key === 'string' && key.startsWith('r12:') ? 20 : 2) *
            1024 *
            1024)) ||
    (recurso.tipo === 'librillo' && marca === undefined) ||
    (pendienteR12 !== undefined &&
      (recurso.tipo !== 'librillo' ||
        (pendienteR12 !== '0' && pendienteR12 !== '1') ||
        typeof key !== 'string' ||
        !/^r12:tf-librillo:.+:(?:r12|pdf:[a-f0-9]{64})(?::sync)?$/.test(key)))
  ) {
    throw new Error('Borrador inválido');
  }
  await modificarBorradores(
    ambito,
    recurso.tipo === 'librillo' ? marca : undefined,
    (store) => {
      if (value === null) store.delete(ambito + key);
      else store.put(value, ambito + key);
      if (pendienteR12 !== undefined)
        store.put(pendienteR12, ambito + 'r12:pendiente');
    },
  );
}

function esMarcaAnterior(marca: unknown): marca is string | null {
  return marca === null || (typeof marca === 'string' && marca.length <= 64);
}

export async function reiniciarBorradoresLibrillo(
  ambito: string,
  anterior: unknown,
  borrado: unknown,
  pendiente: unknown,
  estado: unknown,
): Promise<void> {
  if (
    !esMarcaAnterior(anterior) ||
    typeof borrado !== 'number' ||
    !Number.isSafeInteger(borrado) ||
    borrado < 0 ||
    typeof pendiente !== 'boolean' ||
    (estado !== undefined &&
      (typeof estado !== 'string' || estado.length > 2 * 1024 * 1024))
  )
    throw new Error('Reinicio de borrador inválido');
  const marca = JSON.stringify({ borrado, pendiente });
  await modificarBorradores(
    ambito,
    anterior,
    (store) => {
      if (typeof estado === 'string') {
        store.delete(IDBKeyRange.bound(ambito, `${ambito}\uffff`));
        store.put(estado, ambito + 'estado');
      }
      store.put(marca, ambito + REINICIO);
    },
    marca,
  );
}

export async function modificarBorradores(
  ambito: string,
  marca: string | null | undefined,
  modificar: (store: IDBObjectStore) => void,
  marcaNueva?: string,
): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE, 'readwrite');
    let error: Error | undefined;
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(error ?? tx.error);
    const store = tx.objectStore(TABLE);
    if (marca === undefined) {
      modificar(store);
      return;
    }
    const request = store.get(ambito + REINICIO);
    request.onsuccess = () => {
      const actual = request.result ?? null;
      if (actual === marca) modificar(store);
      else if (actual !== marcaNueva) {
        error = new BorradorReiniciado();
        tx.abort();
      }
    };
  });
}
