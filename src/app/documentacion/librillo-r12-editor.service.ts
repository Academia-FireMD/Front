import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export type ReferenciaR12 = string | [string, number?, boolean?];
export interface EjercicioR12 {
  [key: string]: unknown;
  q?: string;
  o?: string[];
  ok?: number;
  exp?: string;
  trampa?: string;
  f?: string;
  b?: string;
  v?: string;
  g?: string;
  alt?: string[];
  d?: number;
  ev: ReferenciaR12[];
}
export interface HojaR12 {
  [key: string]: unknown;
  tit: string;
  bloques: [string, string, ...unknown[]][];
  test: EjercicioR12[];
  cards: EjercicioR12[];
  datos?: EjercicioR12[];
  sub: [number, string, number?, boolean?][];
}
export interface DocumentoR12 {
  [key: string]: unknown;
  id: string;
  titulo: string;
  hojas: HojaR12[];
}
export interface EditorialR12 {
  documento: DocumentoR12;
  revision: string;
  publicado: boolean;
}

@Injectable({ providedIn: 'root' })
export class LibrilloR12EditorService {
  private readonly http = inject(HttpClient);
  private url(id: number) {
    return `${environment.apiUrl}/documentos/${id}/librillo`;
  }
  abrir(id: number) {
    return this.http.get<EditorialR12>(`${this.url(id)}/editor-r12`);
  }
  guardar(
    id: number,
    documento: DocumentoR12,
    revision: string,
    accion: 'borrador' | 'publicar',
  ) {
    return this.http.put<EditorialR12>(`${this.url(id)}/editor-r12`, {
      documento,
      revision,
      accion,
    });
  }
  previa(id: number) {
    return this.http.get(`${this.url(id)}/app`, {
      params: { edicion: 'R12', vista: 'borrador' },
      responseType: 'text',
    });
  }
}
