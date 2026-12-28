import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { RectanguloPdf } from '../estudio/previa/librillo-pdf-api.service';

export type TipoMaterialDoc = 'test' | 'cards' | 'datos';
export type TipoMarca = 'SUGERIDO' | 'HUECO' | 'TRAMPA';
export type AnclaMaterial =
  | {
      formato: 'pdf';
      revision: string;
      pagina: number;
      rectangulos: RectanguloPdf[];
      texto?: string;
    }
  | { formato: 'r12'; hoja: number; ev: unknown[] };
export type ContenidoMaterial = {
  q?: string;
  o?: string[];
  ok?: number;
  d?: number;
  exp?: string;
  x?: string;
  tr?: string | boolean;
  trampa?: string;
  f?: string;
  b?: string;
  v?: string;
  g?: 'c' | 'l';
  alt?: string[];
};
export const CAMPOS_MATERIAL: Readonly<
  Record<TipoMaterialDoc, readonly string[]>
> = {
  test: ['q', 'o', 'ok', 'd', 'x', 'tr', 'exp', 'trampa'],
  cards: ['f', 'b', 'd'],
  datos: ['q', 'v', 'g', 'alt'],
};
export function contenidoEditable(
  tipo: TipoMaterialDoc,
  contenido: ContenidoMaterial,
): ContenidoMaterial {
  return Object.fromEntries(
    Object.entries(contenido).filter(([k]) =>
      CAMPOS_MATERIAL[tipo].includes(k),
    ),
  );
}
export interface ItemMaterialDoc {
  id?: string;
  origen?: 'r12' | 'documental';
  pendiente?: boolean;
  claveEvaluacion?: string;
  tipo: TipoMaterialDoc;
  contenido: ContenidoMaterial;
  anclas: AnclaMaterial[];
}
export interface MarcaMaterialDoc {
  id?: string;
  tipo: TipoMarca;
  ancla?: AnclaMaterial;
  origen?: 'r12' | 'documental';
  pendiente?: boolean;
  color?: string;
  d?: number;
}
export interface MaterialDoc {
  items: ItemMaterialDoc[];
  marcas: MarcaMaterialDoc[];
}
export interface EditorialDoc {
  documentoId: number;
  titulo: string;
  formato: 'pdf' | 'r12';
  paginas: number;
  revision: string;
  revisionContenido: string;
  material: MaterialDoc;
  publicado: boolean;
}
export interface OperacionEditorial {
  op: 'crear' | 'editar' | 'eliminar';
  tipo: TipoMaterialDoc | 'marca';
  id?: string;
  contenido?: ContenidoMaterial;
  anclas?: AnclaMaterial[];
  tipoMarca?: TipoMarca;
  color?: string;
  d?: number;
}
export interface TextoEditorial {
  documentoId: number;
  formato: 'pdf' | 'r12';
  revisionContenido: string;
  pagina: number;
  paginas: number;
  segmentos: {
    id: string;
    texto: string;
    rectangulo?: RectanguloPdf;
    bloque?: number;
  }[];
  total: number;
  sinTexto: boolean;
}
export interface AprobacionEditorial {
  documentoId: number;
  titulo: string;
  revision: string;
  resumen: {
    items: {
      id: string;
      antes: ItemMaterialDoc | null;
      despues: ItemMaterialDoc | null;
    }[];
    marcas: {
      id: string;
      antes: MarcaMaterialDoc | null;
      despues: MarcaMaterialDoc | null;
    }[];
  };
  expiresAt: string;
  estado: string;
}
@Injectable({ providedIn: 'root' })
export class LibrilloMaterialEditorService {
  private readonly http = inject(HttpClient);
  private url(id: number) {
    return environment.apiUrl + '/documentos/' + id + '/librillo/gestion';
  }
  editor(id: number) {
    return this.http.get<EditorialDoc>(this.url(id));
  }
  guardar(id: number, revision: string, operaciones: OperacionEditorial[]) {
    return this.http.put<EditorialDoc>(this.url(id) + '/borrador', {
      revision,
      operaciones,
    });
  }
  publicar(id: number, revision: string) {
    return this.http.post<EditorialDoc>(this.url(id) + '/publicar', {
      revision,
    });
  }
  texto(id: number, pagina: number, desde = 0, limite = 100) {
    return this.http.get<TextoEditorial>(this.url(id) + '/texto', {
      params: { pagina, desde, limite },
    });
  }
  aprobacion(id: number, aprobacionId: string) {
    return this.http.get<AprobacionEditorial>(
      this.url(id) + '/aprobaciones/' + encodeURIComponent(aprobacionId),
    );
  }
  aprobar(id: number, aprobacionId: string, revision: string) {
    return this.http.post<AprobacionEditorial>(
      this.url(id) +
        '/aprobaciones/' +
        encodeURIComponent(aprobacionId) +
        '/aprobar',
      { revision },
    );
  }
}
