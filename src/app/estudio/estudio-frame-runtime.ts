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
  versionMotor?: 2;
  drafts: Record<string, string>;
  apariencia: AparienciaEstudio;
  preview?: boolean;
  editorialPdf?: 'borrador' | 'publicada';
  formato?: 'pdf' | 'r12';
  capacidades?: {
    practica: boolean;
    cuaderno: boolean;
    retos: boolean;
    editor: boolean;
  };
  previaPublicada?: boolean;
  pdfOriginal?: boolean;
  logoR12?: string;
  pagina?: number;
}
