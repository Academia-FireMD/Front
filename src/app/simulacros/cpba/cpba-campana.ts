import type {
  CampanaCpba,
  EstadoCampanaCpba,
  Examen,
} from '../../examen/models/examen.model';

/** SKU exacto del producto WooCommerce que identifica el simulacro CPBA. */
export const CPBA_CAMPANA_SKU = 'CPBA-SIMULACRO-GRATIS-2026';
/** Apertura oficial: 28/12/2026 06:00 UTC = 07:00 en Madrid (CET). */
export const CPBA_CAMPANA_APERTURA_ISO = '2026-12-28T06:00:00.000Z';
/** Cierre oficial: 30/12/2026 20:00 UTC = 21:00 en Madrid (CET). */
export const CPBA_CAMPANA_CIERRE_ISO = '2026-12-30T20:00:00.000Z';
export const CPBA_CAMPANA_DURACION_MINUTOS = 60;

const formateadorFechaMadrid = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const formateadorHoraMadrid = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function esSkuCampanaCpba(sku?: string | null): boolean {
  return sku === CPBA_CAMPANA_SKU;
}

export function esExamenCampanaCpba(
  examen?: Pick<Examen, 'cpba' | 'woocommerceSku'> | null,
): boolean {
  return !!examen && (!!examen.cpba || esSkuCampanaCpba(examen.woocommerceSku));
}

export function esInfoCampanaCpba(
  cpba?: CampanaCpba | null,
): cpba is CampanaCpba {
  return !!cpba && typeof cpba.apertura === 'string' && !!cpba.estado;
}

/** Fecha y hora en Madrid, legibles, independientes de la zona del navegador. */
export function fechaHoraMadrid(iso?: string | null): string {
  if (!iso) return '';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  const partes = Object.fromEntries(
    formateadorFechaMadrid
      .formatToParts(fecha)
      .map((parte) => [parte.type, parte.value]),
  );
  return `${partes['day']} de ${partes['month']} de ${partes['year']} a las ${partes['hour']}:${partes['minute']} (Madrid)`;
}

export function horaMadrid(iso?: string | null): string {
  if (!iso) return '';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  return formateadorHoraMadrid.format(fecha);
}

export function restanteMs(
  objetivo: string | Date | null | undefined,
  ahora: number = Date.now(),
): number {
  if (!objetivo) return 0;
  const instante =
    objetivo instanceof Date
      ? objetivo.getTime()
      : new Date(objetivo).getTime();
  if (Number.isNaN(instante)) return 0;
  return Math.max(0, instante - ahora);
}

export function formatearCuentaAtras(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const dias = Math.floor(total / 86400);
  const horas = Math.floor((total % 86400) / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  const segundos = total % 60;
  const hh = String(horas).padStart(2, '0');
  const mm = String(minutos).padStart(2, '0');
  const ss = String(segundos).padStart(2, '0');
  return dias > 0 ? `${dias}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

export function esTramoFinalCampana(
  cierreIso: string,
  ahora: number = Date.now(),
): boolean {
  const restante = restanteMs(cierreIso, ahora);
  return restante > 0 && restante <= CPBA_CAMPANA_DURACION_MINUTOS * 60 * 1000;
}

/** Los resultados solo se muestran con el examen cerrado o en estado RESULTADOS. */
export function resultadosCampanaDisponibles(
  cpba: Pick<CampanaCpba, 'estado' | 'cierre'> | null | undefined,
  ahora: number = Date.now(),
): boolean {
  if (!cpba) return false;
  if (cpba.estado === 'RESULTADOS') return true;
  if (cpba.estado === 'ENTREGADO') {
    return ahora >= new Date(cpba.cierre).getTime();
  }
  return false;
}

export function etiquetaEstadoCampana(
  estado?: EstadoCampanaCpba | null,
): string {
  const etiquetas: Record<EstadoCampanaCpba, string> = {
    SIN_ACCESO: 'Sin acceso',
    ESPERA: 'En espera',
    DISPONIBLE: 'Disponible',
    EN_CURSO: 'En curso',
    ENTREGADO: 'Entrega registrada',
    CERRADO: 'Cerrado',
    RESULTADOS: 'Resultados disponibles',
  };
  return estado ? etiquetas[estado] : '';
}
