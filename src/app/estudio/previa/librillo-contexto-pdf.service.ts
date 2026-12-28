import { Injectable, signal } from '@angular/core';
import type { EdicionPdf, ReferenciaPdf } from './librillo-pdf-api.service';

export interface ContextoPdfLibrillo {
  doc: number;
  revision: string;
  pagina: number;
}

export type PestanaLibrillo = 'lectura' | 'practica' | 'anotaciones';

@Injectable()
export class LibrilloContextoPdfService {
  readonly contexto = signal<ContextoPdfLibrillo | null>(null);
  readonly referenciasAdmin = signal<
    (EdicionPdf & { referencias: ReferenciaPdf[] }) | null
  >(null);
  readonly pestana = signal<PestanaLibrillo>('lectura');
}
