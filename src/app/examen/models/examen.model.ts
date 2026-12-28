import type { Pregunta } from '../../shared/models/pregunta.model';
import type { Oposicion } from '../../shared/models/subscription.model';
import type { Test } from '../../shared/models/test.model';
import type { MetodoCalificacion } from '../../shared/models/user.model';

export enum EstadoExamen {
  BORRADOR = 'BORRADOR',
  PUBLICADO = 'PUBLICADO',
  ARCHIVADO = 'ARCHIVADO',
}

export enum TipoAcceso {
  PUBLICO = 'PUBLICO',
  RESTRINGIDO = 'RESTRINGIDO',
  SIMULACRO = 'SIMULACRO',
  COLABORATIVO = 'COLABORATIVO',
}

export interface CondicionColaborativa {
  id?: number;
  numeroPreguntas: number;
  temasRequeridos: number[];
  orden?: number;
}

export type EstadoCampanaCpba =
  | 'SIN_ACCESO'
  | 'ESPERA'
  | 'DISPONIBLE'
  | 'EN_CURSO'
  | 'ENTREGADO'
  | 'CERRADO'
  | 'RESULTADOS';

/**
 * Contrato de la campaña CPBA-SIMULACRO-GRATIS-2026. El backend lo añade
 * opcionalmente a la respuesta de listado/detalle del examen real de la
 * campaña (vinculado por SKU de WooCommerce).
 */
export interface CampanaCpba {
  apertura: string;
  cierre: string;
  estado: EstadoCampanaCpba;
  testId?: number;
  fin?: string;
}

export interface Examen {
  id: number;
  titulo: string;
  descripcion: string;
  duracion: number;
  estado: EstadoExamen;
  tipoAcceso: TipoAcceso;
  codigoAcceso?: string;
  fechaActivacion?: Date;
  fechaSolucion?: Date;
  fechaPreparatoria?: Date;
  fechaFinPreparatoria?: Date;
  numeroPreguntas?: number;
  temasColaborativos?: number[];
  condicionesColaborativas?: CondicionColaborativa[];
  metodoCalificacion?: MetodoCalificacion;
  relevancia: Oposicion[];
  creadorId: number;
  testId?: number;
  test?: Test;
  preguntas?: Pregunta[];
  preguntasReserva?: Pregunta[];

  // Campos de vinculación con WooCommerce para simulacros
  woocommerceProductId?: string;
  woocommerceSku?: string;
  woocommerceProductName?: string;
  /**
   * Precio de compra in-app (1-clic COF), derivado del cache de WooCommerce por
   * el backend en el detalle del simulacro. `null` ⇒ no comprable in-app (sin
   * producto WC, no publicado o sin precio válido). Solo para mostrar; el cobro
   * revalida el precio real en el servidor.
   */
  precioSimulacro?: number | null;
  /** Estado y ventana de la campaña CPBA (solo en el examen de la campaña). */
  cpba?: CampanaCpba | null;

  createdAt: Date;
  updatedAt: Date;
}

/**
 * Item de la tienda de simulacros: un simulacro comprable para el alumno con su
 * precio (derivado del cache WC por el backend) y su estado de acceso.
 */
export interface SimulacroTienda {
  id: number;
  titulo: string;
  descripcion?: string | null;
  relevancia: Oposicion[];
  precio: number;
  woocommerceProductId: string;
  woocommerceSku?: string | null;
  /** INCLUIDO = el plan ADVANCED/PREMIUM ya lo incluye · COMPRADO = consumible activo · COMPRABLE = 1-clic COF */
  estado: 'INCLUIDO' | 'COMPRADO' | 'COMPRABLE';
}

/**
 * Respuesta de la compra in-app de un simulacro por COF (1-clic). Misma forma
 * que la de cursos salvo que el éxito devuelve `consumibleId` y `wooProductId`
 * es un string (Examen.woocommerceProductId). No hay caso "YA_TIENES": un
 * simulacro es un consumible comprable varias veces.
 */
export type ComprarSimulacroCofResponse =
  | { success: true; consumibleId?: number; mensaje: string }
  | {
      success: false;
      requiereCheckout: true;
      wooProductId: string;
      mensaje: string;
    }
  | {
      success: false;
      error: 'PAGO_RECHAZADO' | 'ERROR_TEMPORAL';
      wooProductId?: string;
      mensaje: string;
    };

/** Body de la compra COF del simulacro según el precio visible al alumno. */
export interface ComprarSimulacroCofDto {
  idempotencyKey: string;
  importeConfirmado: number;
}

export type EstadoImpugnacion = 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA';

export interface SolicitudImpugnacion {
  id: number;
  motivo: string;
  createdAt: string;
  estado: string;
  alumno: string;
}

export interface PreguntaImpugnada {
  preguntaId: number;
  identificador: string;
  descripcion: string;
  respuestas: string[];
  respuestaCorrectaIndex: number;
  deReserva: boolean;
  anulada: boolean;
  estado: EstadoImpugnacion;
  solicitudes: SolicitudImpugnacion[];
}

export interface ImpugnacionesExamen {
  /** Preguntas con alguna solicitud pendiente. */
  pendientes: number;
  /** Alumnos con intento en este examen. */
  alumnos: number;
  preguntas: PreguntaImpugnada[];
}
