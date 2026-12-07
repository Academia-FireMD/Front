import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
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
  trampa?: string;
  f?: string;
  b?: string;
  v?: string;
  g?: 'c' | 'l';
  alt?: string[];
};
export interface ItemMaterialDoc {
  id?: string;
  claveEvaluacion?: string;
  tipo: TipoMaterialDoc;
  contenido: ContenidoMaterial;
  anclas: AnclaMaterial[];
}
export interface MarcaMaterialDoc {
  id?: string;
  tipo: TipoMarca;
  ancla: AnclaMaterial;
  color?: string;
  d?: number;
}
export interface MaterialDoc {
  items: ItemMaterialDoc[];
  marcas: MarcaMaterialDoc[];
}
export interface EditorialDoc {
  revision: string;
  revisionContenido: string;
  material: MaterialDoc;
  publicado: boolean;
}
@Injectable({ providedIn: 'root' })
export class LibrilloMaterialEditorService {
  private readonly http = inject(HttpClient);
  private url(id: number) {
    return environment.apiUrl + '/documentos/' + id + '/librillo/estudio';
  }
  metadata(id: number) {
    return this.http.get<{
      versionMotor: number;
      revisionPdf: string;
      revisionContenido: string;
      titulo: string;
      paginas: number;
    }>(this.url(id), { params: { formato: 'pdf', vista: 'borrador' } });
  }
  editor(id: number, revisionPdf: string) {
    return this.http.get<EditorialDoc>(this.url(id) + '/editor', {
      params: { formato: 'pdf', revision: revisionPdf },
    });
  }
  guardar(
    id: number,
    revisionPdf: string,
    revision: string,
    accion: 'borrador' | 'publicar',
    material: MaterialDoc,
  ) {
    return this.http.put<EditorialDoc>(
      this.url(id) + '/editor',
      { revision, accion, material },
      { params: { formato: 'pdf', revision: revisionPdf } },
    );
  }
}

/** Una API anterior conserva su editor de referencias. Con V2 el mismo
 * enlace de Documentación abre el editor gráfico completo. */
export const elegirEditorLibrillo: CanActivateFn = (route) => {
  if (route.queryParamMap.get('legacy') === '1') return true;
  const router = inject(Router);
  const api = inject(LibrilloMaterialEditorService);
  const id = Number(route.paramMap.get('documentoId'));
  if (!Number.isSafeInteger(id) || id <= 0) return true;
  const destino = () =>
    router.createUrlTree(['/app/documentacion/librillo/editor-comun', id], {
      queryParams: route.queryParams,
    });
  return api.metadata(id).pipe(
    map((d) => (d?.versionMotor === 2 ? destino() : true)),
    catchError((e: unknown) =>
      of(e instanceof HttpErrorResponse && e.status === 404 ? true : destino()),
    ),
  );
};
