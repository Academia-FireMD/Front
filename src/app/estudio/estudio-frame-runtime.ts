import { AppearancePreference } from '../shared/models/appearance.model';

export type EstadoEstudio =
  | 'loading'
  | 'ready'
  | 'saving'
  | 'pending'
  | 'saved'
  | 'offline'
  | 'error'
  | 'limited';
export type CanalEstudio = 'progreso' | 'reto';

export interface RespuestaPuente {
  status: number;
  result: unknown;
}

export interface AparienciaEstudio {
  tema: 'light' | 'dark';
  preferencia?: AppearancePreference;
  colores: Record<string, string>;
}

export interface ConfigFrame {
  origin: string;
  instance: string;
  edition: string;
  drafts: Record<string, string>;
  apariencia: AparienciaEstudio;
  preview?: boolean;
  previaPublicada?: boolean;
  pdfOriginal?: boolean;
  logoR12?: string;
  pagina?: number;
}
