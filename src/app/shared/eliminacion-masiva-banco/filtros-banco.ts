import { parseISO } from 'date-fns';
import type { FilterConfig } from '../generic-list/generic-list.component';
import { Rol, Usuario } from '../models/user.model';

type OrigenBanco = 'ACADEMIA' | 'ALUMNOS';

export interface EntradaBanco {
  examenId?: number | null;
  createdById?: number | null;
  createdBy?: { rol?: Rol } | null;
}

export type ActorBanco = Pick<Usuario, 'id' | 'rol'>;

export const filtrosFechaCreacion: FilterConfig[] = [
  { key: 'creadaDesde', label: 'Fecha de creación desde', type: 'date' },
  { key: 'creadaHasta', label: 'Fecha de creación hasta', type: 'date' },
];

export const filtroOrigenBanco: FilterConfig = {
  key: 'origen',
  label: 'Origen del material',
  type: 'dropdown',
  placeholder: 'Todos los orígenes',
  options: [
    { label: 'Todos los orígenes', value: null },
    { label: 'Academia', value: 'ACADEMIA' },
    { label: 'Alumnos', value: 'ALUMNOS' },
  ],
  hideInSelection: true,
};

function inicioDiaIso(valor: unknown, sumarDias = 0): string | undefined {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return;
  const dia = parseISO(valor);
  if (!Number.isFinite(dia.getTime())) return;
  dia.setDate(dia.getDate() + sumarDias);
  return dia.toISOString();
}

export function filtrosBanco(
  filtros: Record<string, unknown> | undefined,
  administrador: boolean,
  seleccionActiva: boolean,
) {
  const { creadaDesde, creadaHasta, origen, ...where } = filtros ?? {};
  const gte = inicioDiaIso(creadaDesde);
  const lt = inicioDiaIso(creadaHasta, 1);
  if (gte || lt) {
    where['createdAt'] = { ...(gte && { gte }), ...(lt && { lt }) };
  }
  if (administrador && seleccionActiva) {
    where['origen'] = 'ACADEMIA';
  } else if (administrador && (origen === 'ACADEMIA' || origen === 'ALUMNOS')) {
    where['origen'] = origen;
  }
  return Object.keys(where).length ? where : undefined;
}

export function origenEntradaBanco(
  entrada: EntradaBanco,
): OrigenBanco | undefined {
  if (entrada.createdBy?.rol === Rol.ALUMNO) return 'ALUMNOS';
  if (
    entrada.createdById === null ||
    (entrada.createdById === undefined && entrada.createdBy === null) ||
    entrada.createdBy?.rol === Rol.ADMIN ||
    entrada.createdBy?.rol === Rol.SUPERADMIN
  ) {
    return 'ACADEMIA';
  }
  return undefined;
}

export function puedeEliminarEnBanco(
  actor: ActorBanco | null,
  soloAcademia: boolean,
) {
  return soloAcademia
    ? actor?.rol === Rol.ADMIN || actor?.rol === Rol.SUPERADMIN
    : actor?.rol === Rol.ALUMNO;
}

export function motivoNoEliminableBanco(
  entrada: EntradaBanco,
  actor: ActorBanco | null,
  soloAcademia: boolean,
): string | undefined {
  if (entrada.examenId != null) return 'Pertenece a un examen';
  if (!actor || !puedeEliminarEnBanco(actor, soloAcademia))
    return 'Sin permiso';
  if (soloAcademia && origenEntradaBanco(entrada) !== 'ACADEMIA') {
    return 'Solo se puede eliminar material de la academia';
  }
  if (!soloAcademia && entrada.createdById !== actor.id) {
    return 'Solo puedes eliminar tu propio material';
  }
  return undefined;
}
