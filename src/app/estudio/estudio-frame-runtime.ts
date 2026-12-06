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
  colores: Record<string, string>;
}

export interface ConfigFrame {
  origin: string;
  instance: string;
  edition: string;
  drafts: Record<string, string>;
  apariencia: AparienciaEstudio;
  preview?: boolean;
  pagina?: number;
}
