import type { Modulo } from '../services/modulo.service';
import type { Oposicion } from './subscription.model';
import type { Test } from './test.model';
import type { Rol, TipoDePlanificacionDeseada, Usuario } from './user.model';

// Re-export Oposicion from subscription model for backwards compatibility
export { Oposicion } from './subscription.model';

export interface Pregunta {
  id: number;
  identificador: string;
  relevancia: Oposicion[];
  dificultad: Dificultad;
  tema: Tema;
  temaId: number;
  descripcion: string;
  solucion: string;
  respuestas: string[];
  respuestaCorrectaIndex: number;
  seguridad: SeguridadAlResponder;
  tests: Test[];
  impugnada?: boolean;
  motivoImpugnacion?: string;
  deReserva?: boolean;
  orden?: number;
  examenId?: number | null;
  ReporteFallo: PreguntaFallo[];
  generadoPorIA?: boolean;
  createdById?: number | null;
  createdBy?: { rol?: Rol } | null;
}

export interface PreguntaFallo {
  id: number;
  preguntaId: number;
  usuarioId: number;
  descripcion: string;
  createdAt: Date;
  updatedAt: Date;
  resuelto: boolean;
  resueltoEn?: string | null;
  resueltoPorId?: number | null;
  pregunta?: Pregunta; // Relación opcional con Pregunta
  usuario?: Usuario; // Relación opcional con Usuario
}

export interface Tema {
  id: number;
  numero: number;
  descripcion?: string;
  categoria?: string;
  moduloId?: number;
  modulo?: Modulo;
}

export enum Dificultad {
  BASICO = 'BASICO',
  INTERMEDIO = 'INTERMEDIO',
  DIFICIL = 'DIFICIL',
  PRIVADAS = 'PRIVADAS',
  PUBLICAS = 'PUBLICAS',
  EXAMEN = 'EXAMEN',
  COLABORATIVA = 'COLABORATIVA',
}

export enum SeguridadAlResponder {
  CERO_POR_CIENTO = 'CERO_POR_CIENTO',
  CINCUENTA_POR_CIENTO = 'CINCUENTA_POR_CIENTO',
  SETENTA_Y_CINCO_POR_CIENTO = 'SETENTA_Y_CINCO_POR_CIENTO',
  CIEN_POR_CIENTO = 'CIEN_POR_CIENTO',
}

// Comunidad = Región geográfica del usuario (para perfil)
export enum Comunidad {
  MADRID = 'MADRID',
  VALENCIA = 'VALENCIA',
  MURCIA = 'MURCIA',
  CANARIAS = 'CANARIAS',
  CEUTA = 'CEUTA',
  MELILLA = 'MELILLA',
  GALICIA = 'GALICIA',
  ASTURIAS = 'ASTURIAS',
  VASCO = 'VASCO',
  NAVARRA = 'NAVARRA',
  BALEARES = 'BALEARES',
  ANDALUCIA = 'ANDALUCIA',
  ARAGON = 'ARAGON',
  CASTILLALAMANCHA = 'CASTILLALAMANCHA',
  CASTILLAYLEON = 'CASTILLAYLEON',
  CATALUNYA = 'CATALUNYA',
  EXTREMADURA = 'EXTREMADURA',
}

export const duracionesDisponibles = [
  { label: '4-6 Horas', value: 'FRANJA_CUATRO_A_SEIS_HORAS' },
  { label: '6-8 Horas', value: 'FRANJA_SEIS_A_OCHO_HORAS' },
];

export enum NivelOposicion {
  INICIACION = 'INICIACION',
  AVANZADO = 'AVANZADO',
}

export const nivelesDisponibles = [
  { label: 'Iniciación', value: 'INICIACION' },
  { label: 'Avanzado', value: 'AVANZADO' },
];

export const matchKeyWithLabel = (key: TipoDePlanificacionDeseada) => {
  return duracionesDisponibles.find((e) => e.value == key)?.label ?? '';
};
