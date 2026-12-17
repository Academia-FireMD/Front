import { Dificultad, Tema } from './pregunta.model';
import { Oposicion } from './subscription.model';
import { TestStatus } from './test.model';
import { Rol, Usuario } from './user.model';

export interface FlashcardTest {
  id: number;
  usuarioId: number; // Relación con Usuario
  status: TestStatus; // CREADO, EMPEZADO, FINALIZADO
  flashcards: FlashcardTestItem[]; // Relación con las flashcards del test
  createdAt: Date;
  updatedAt: Date;
  esDeRepaso?: boolean;
  origenLibrillo?: {
    temaId?: number;
    modo?: string;
    alcance?: string;
  } | null;
  repeticionDeId?: number | null;
  puedeRepetir?: boolean;
  puedeOtraTanda?: boolean;
}

export interface FlashcardTestItem {
  id: number;
  flashcardId: number; // Relación con FlashcardData
  testId: number; // Relación con FlashcardTest
  respuesta: FlashcardRespuesta[]; // Relación con FlashcardRespuesta
  flashcard: FlashcardData;
  createdAt: Date;
  mostrarSolucion?: boolean;
}

export interface FlashcardRespuesta {
  id: number;
  flashcardId: number; // Relación con FlashcardData
  testItemId: number; // Relación con FlashcardTestItem
  estado: EstadoFlashcard; // BIEN, MAL, REVISAR
  createdAt: Date;
}

export interface FlashcardData {
  id: number;
  identificador: string;
  relevancia: Oposicion[]; // Array de oposiciones
  dificultad: Dificultad; // Enum DificultadFlashcards
  temaId: number; // Relación con Tema
  descripcion: string;
  solucion: string;
  createdAt: Date;
  updatedAt: Date;
  tema?: Tema;
  ReporteFallo: FlashcardDataFallo[];
  generadoPorIA?: boolean;
  createdBy?: { rol?: Rol } | null;
}

export interface FlashcardDataFallo {
  id: number;
  flashcardDataId: number;
  usuarioId: number;
  descripcion: string;
  createdAt: Date;
  updatedAt: Date;
  usuario?: Usuario;
}

export enum EstadoFlashcard {
  BIEN = 'BIEN',
  MAL = 'MAL',
  REVISAR = 'REVISAR',
}
