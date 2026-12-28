import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import type {
  CuadernoPdfAnterior,
  CuadernoPdfAnteriorDetalle,
} from './estudio-recuperacion-pdf';

export type PerfilPsico = 'cv' | 'cam';
export interface LibrilloCatalogado {
  edicion: string;
  titulo: string;
}

export interface Librillo extends LibrilloCatalogado {
  documentoId: number;
}

export type RecursoEstudio =
  | { tipo: 'psico' }
  | { tipo: 'librillo'; documentoId: number };

export interface ContextoEstudioV2 {
  formato: 'pdf' | 'r12';
  revision?: string;
  previa?: 'publicada' | 'borrador';
}

export interface ItemMaterialV2 {
  tipo: 'test' | 'cards' | 'datos';
  anclas?: Array<{ formato?: 'pdf' | 'r12'; hoja?: number }>;
}

export interface MetadataEstudioV2 {
  versionMotor: 2;
  formato: 'pdf' | 'r12';
  revisionContenido: string;
  titulo: string;
  paginas?: number;
  hojas?: number;
  material?: { items?: ItemMaterialV2[] };
  capacidades: {
    practica: boolean;
    cuaderno: boolean;
    retos: boolean;
    editor: boolean;
  };
}

export interface OperacionEstudio {
  method: 'GET' | 'POST' | 'PUT';
  path: string;
  body?: unknown;
  perfil?: PerfilPsico;
  params?: Record<string, string>;
}

@Injectable({ providedIn: 'root' })
export class EstudioApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  metadata(recurso: RecursoEstudio, contexto: ContextoEstudioV2) {
    return this.http.get<MetadataEstudioV2>(
      this.recursoUrl(recurso) + '/estudio',
      {
        params: this.paramsV2(contexto),
      },
    );
  }

  htmlV2(recurso: RecursoEstudio, contexto: ContextoEstudioV2) {
    return this.http.get(this.recursoUrl(recurso) + '/estudio/app', {
      params: this.paramsV2(contexto),
      responseType: 'text',
    });
  }

  cuadernoPdf(recurso: RecursoEstudio, contexto: ContextoEstudioV2) {
    return this.http.get(this.recursoUrl(recurso) + '/estudio/cuaderno', {
      params: this.paramsV2(contexto),
    });
  }

  cuadernosPdfAnteriores(recurso: RecursoEstudio, contexto: ContextoEstudioV2) {
    return this.http.get<CuadernoPdfAnterior[]>(
      this.recursoUrl(recurso) + '/estudio/cuaderno/anteriores',
      { params: this.paramsV2(contexto) },
    );
  }

  cuadernoPdfAnterior(
    recurso: RecursoEstudio,
    contexto: ContextoEstudioV2,
    revisionAnterior: string,
  ) {
    return this.http.get<CuadernoPdfAnteriorDetalle>(
      this.recursoUrl(recurso) +
        '/estudio/cuaderno/anteriores/' +
        encodeURIComponent(revisionAnterior),
      { params: this.paramsV2(contexto) },
    );
  }

  private paramsV2(contexto: ContextoEstudioV2): Record<string, string> {
    return {
      formato: contexto.formato,
      ...(contexto.revision ? { revision: contexto.revision } : {}),
      ...(contexto.previa ? { vista: contexto.previa } : {}),
    };
  }

  html(recurso: RecursoEstudio, edicion?: string, previaPublicada = false) {
    return this.http.get(`${this.recursoUrl(recurso)}/app`, {
      responseType: 'text',
      params: {
        ...(edicion ? { edicion } : {}),
        ...(previaPublicada ? { vista: 'publicada' } : {}),
      },
    });
  }

  librillo(documentoId: number) {
    return this.http.get<Librillo>(
      `${this.base}/documentos/${documentoId}/librillo`,
    );
  }

  ejecutar(
    recurso: RecursoEstudio,
    operacion: OperacionEstudio,
    edicion?: string,
    contenido?: string,
    contexto?: ContextoEstudioV2,
  ) {
    const params: Record<string, string> = {
      ...(contexto
        ? this.paramsV2(contexto)
        : edicion
          ? { edicion }
          : operacion.perfil
            ? { p: operacion.perfil }
            : {}),
      ...operacion.params,
    };
    return this.http.request<unknown>(
      operacion.method,
      `${this.recursoUrl(recurso)}${contexto ? '/estudio' : ''}${operacion.path}`,
      {
        body: operacion.body,
        params,
        headers:
          contenido && operacion.path !== '/retos'
            ? { 'X-Librillo-Contenido': contenido }
            : {},
      },
    );
  }

  admin<T>(path: string, perfil?: PerfilPsico) {
    return this.http.get<T>(`${this.base}/psico/admin/${path}`, {
      params: perfil ? { p: perfil } : {},
    });
  }

  descargarCsv(semana: string, perfil: PerfilPsico) {
    return this.http.get(`${this.base}/psico/admin/week/${semana}.csv`, {
      params: { p: perfil },
      responseType: 'blob',
    });
  }

  borrarAlumno(id: string) {
    return this.http.post(
      `${this.base}/psico/admin/alumno/${encodeURIComponent(id)}/borrar`,
      { confirmar: id },
    );
  }

  revisarReporte(ref: string) {
    return this.http.post(`${this.base}/psico/admin/reports/done`, { ref });
  }

  private recursoUrl(recurso: RecursoEstudio): string {
    return recurso.tipo === 'psico'
      ? `${this.base}/psico`
      : `${this.base}/documentos/${recurso.documentoId}/librillo`;
  }
}
