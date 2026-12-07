import {
  OperacionEstudio,
  PerfilPsico,
  RecursoEstudio,
} from './estudio-api.service';

export const SEMANA_PSICO = /^\d{4}-S(?:0[1-9]|[1-4][0-9]|5[0-3])$/;
export const REFERENCIA_PSICO = /^[a-z0-9_]{1,24}\.[1-3]\.\d{1,10}$/i;
const PARTE =
  /^(?:prog|subr|preg|pos|(?:tinta|notas)\d{1,20}|img[a-z0-9]{4,20})$/;
const ID = /^[\w-]{1,100}$/;
const MAX_PARTE_R12 = 1_500_000;
const MAX_LOTE_R12 = 18 * 1024 * 1024;

export function registro(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function entero(
  value: unknown,
  max = Number.MAX_SAFE_INTEGER,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= max
  );
}

function texto(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value);
}

function jsonSeguro(value: unknown, maxBytes: number): unknown {
  try {
    const serialized = JSON.stringify(value, (key, item) =>
      ['__proto__', 'constructor', 'prototype', 'hasOwnProperty'].includes(key)
        ? undefined
        : item,
    );
    if (
      serialized.length <= maxBytes &&
      new TextEncoder().encode(serialized).length <= maxBytes
    ) {
      return JSON.parse(serialized);
    }
  } catch {
    // Solo se transmiten valores JSON acotados.
  }
  return null;
}

export function operacionEstudio(
  recurso: RecursoEstudio,
  args: unknown,
  edicion?: string,
  versionMotor?: 2,
): OperacionEstudio | null {
  if (!registro(args)) return null;
  return recurso.tipo === 'psico'
    ? operacionPsico(args)
    : operacionLibrillo(args, edicion, versionMotor);
}

function operacionPsico(
  args: Record<string, unknown>,
): OperacionEstudio | null {
  const { path, method } = args;
  if (typeof path !== 'string' || path.length > 65) return null;
  if (path === '/me' && method === 'GET') return { method, path };
  const body = registro(args['body']) ? args['body'] : {};
  if (path === '/state' && method === 'PUT') {
    const { state, rev, updatedAt, opId } = body;
    if (
      !registro(state) ||
      !entero(rev) ||
      !entero(updatedAt) ||
      !texto(opId, ID)
    )
      return null;
    const seguro = jsonSeguro(state, 600_000);
    return seguro
      ? { method, path, body: { state: seguro, rev, updatedAt, opId } }
      : null;
  }
  if (path === '/alias' && method === 'PUT') {
    const { alias } = body;
    return alias === null || (typeof alias === 'string' && alias.length <= 16)
      ? { method, path, body: { alias } }
      : null;
  }
  if (path === '/report' && method === 'POST') {
    const { g, l, s, reason, note, pid } = body;
    if (
      !texto(g, /^[a-z0-9_]{1,24}$/i) ||
      !entero(l, 3) ||
      l < 1 ||
      !entero(s, 4294967295) ||
      s < 1 ||
      !entero(reason, 4) ||
      typeof note !== 'string' ||
      note.length > 200 ||
      !esPerfil(pid)
    )
      return null;
    return { method, path, body: { g, l, s, reason, note, pid } };
  }
  const week =
    /^\/week\/(start|answer|finish|\d{4}-S\d{2}\/(?:result|ranking))(?:\?p=(cv|cam))?$/.exec(
      path,
    );
  if (!week) return null;
  const accion = week[1];
  const perfil: PerfilPsico = week[2] === 'cam' ? 'cam' : 'cv';
  const destino = `/week/${accion}`;
  if (method === 'GET' && SEMANA_PSICO.test(accion.split('/')[0]))
    return { method, path: destino, perfil };
  if (method !== 'POST') return null;
  if (accion === 'start') return { method, path: destino, perfil, body: {} };
  const { week: semana, attemptId, i, sel, base, opId } = body;
  if (!texto(semana, SEMANA_PSICO) || !texto(attemptId, ID)) return null;
  if (accion === 'finish')
    return { method, path: destino, perfil, body: { week: semana, attemptId } };
  if (
    accion === 'answer' &&
    entero(i, 44) &&
    (sel === -1 || entero(sel, 5)) &&
    (base === undefined || entero(base)) &&
    texto(opId, ID)
  ) {
    return {
      method,
      path: destino,
      perfil,
      body: { week: semana, attemptId, i, sel, base, opId },
    };
  }
  return null;
}

function esPerfil(value: unknown): value is PerfilPsico {
  return value === 'cv' || value === 'cam';
}

function operacionLibrillo(
  args: Record<string, unknown>,
  edicion?: string,
  versionMotor?: 2,
): OperacionEstudio | null {
  const { op, payload, borrado } = args;
  if (op === 'retos') return operacionRetos(args, edicion, versionMotor);
  if (op === 'indice') return { method: 'GET', path: '/indice' };
  if (
    op === 'leer' &&
    Array.isArray(payload) &&
    payload.length <= 64 &&
    payload.every((key) => texto(key, PARTE))
  ) {
    return {
      method: 'POST',
      path: '/leer',
      body: { nombres: [...new Set(payload)] },
    };
  }
  if (op === 'borrar')
    return entero(borrado)
      ? { method: 'POST', path: '/guardar', body: { borrar: true, borrado } }
      : null;
  const generacion = borrado === undefined ? 0 : borrado;
  if (op !== 'guardar' || !registro(payload) || !entero(generacion))
    return null;
  const entries = Object.entries(payload);
  if (!entries.length || entries.length > 64) return null;
  const partes: Record<string, { base: number; at: number; j: string | null }> =
    {};
  for (const [key, value] of entries) {
    if (!PARTE.test(key) || !registro(value)) return null;
    const { base, at, j } = value;
    // El servidor confirma `big` por parte y deja que el resto progrese.
    if (
      !entero(base) ||
      !entero(at) ||
      (j !== null &&
        (typeof j !== 'string' ||
          (edicion === 'R12'
            ? new TextEncoder().encode(j).length > MAX_PARTE_R12
            : j.length > 1024 * 1024)))
    )
      return null;
    partes[key] = { base, at, j };
  }
  if (
    edicion === 'R12' &&
    new TextEncoder().encode(JSON.stringify({ partes, borrado: generacion }))
      .length > MAX_LOTE_R12
  )
    return null;
  return {
    method: 'POST',
    path: '/guardar',
    body: { partes, borrado: generacion },
  };
}

// El documento y la identidad proceden exclusivamente del contexto autenticado.
function operacionRetos(
  args: Record<string, unknown>,
  edicion?: string,
  versionMotor?: 2,
): OperacionEstudio | null {
  const alias = /^[a-z0-9][a-z0-9._-]{1,18}[a-z0-9]$/;
  const accion = args['accion'];
  const destino = args['alias'];
  const body = args['payload'];
  if (
    (accion === 'compartido' || accion === 'ranking') &&
    texto(destino, alias)
  )
    return { method: 'GET', path: '/retos', params: { [accion]: destino } };
  if (!registro(body)) return null;
  if (accion === 'compartir') {
    const { alias: autor, at, j } = body;
    if (
      !texto(autor, alias) ||
      !entero(at) ||
      (j !== null &&
        (typeof j !== 'string' ||
          (edicion === 'R12'
            ? new TextEncoder().encode(j).length > MAX_PARTE_R12
            : j.length > 1024 * 1024)))
    )
      return null;
    return {
      method: 'POST',
      path: '/retos',
      params: { compartir: '1' },
      body: { alias: autor, at, j },
    };
  }
  if (accion === 'reto' && texto(destino, alias)) {
    const { alias: alumno, n, a, e, b, nota, at, compartidoAt } = body;
    if (
      !texto(alumno, alias) ||
      !entero(n) ||
      !entero(a) ||
      !entero(e) ||
      !entero(b) ||
      (at !== undefined && !entero(at)) ||
      (versionMotor === 2 && !entero(compartidoAt)) ||
      typeof nota !== 'number' ||
      !Number.isFinite(nota) ||
      nota < 0 ||
      nota > 10 ||
      a + e + b !== n
    )
      return null;
    return {
      method: 'POST',
      path: '/retos',
      params: { reto: destino },
      body: {
        alias: alumno,
        n,
        a,
        e,
        b,
        nota,
        ...(at === undefined ? {} : { at }),
        ...(versionMotor === 2 ? { compartidoAt } : {}),
      },
    };
  }
  return null;
}
