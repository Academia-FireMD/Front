import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiBaseService } from '../../services/api-base.service';
import {
  Documento,
  ModuloTemario,
} from '../../shared/models/documentacion.model';
import {
  PaginatedResult,
  PaginationFilter,
} from '../../shared/models/pagination.model';

@Injectable({
  providedIn: 'root',
})
export class DocumentosService extends ApiBaseService {
  constructor(private http: HttpClient) {
    super(http);
    this.controllerPrefix = '/documentos';
  }

  public uploadDocumento$(formData: FormData): Observable<Documento> {
    return this.post('/upload', formData) as Observable<Documento>;
  }

  /**
   * Obtener documentos públicos
   * @param filter Filtro de paginación
   */
  public getDocumentosPublicos$(
    filter: PaginationFilter,
  ): Observable<PaginatedResult<Documento>> {
    return this.post('/publicos', filter) as Observable<
      PaginatedResult<Documento>
    >;
  }

  public getDocumentosAdministracion$(
    filter: PaginationFilter,
  ): Observable<PaginatedResult<Documento>> {
    return this.post('/administracion', filter) as Observable<
      PaginatedResult<Documento>
    >;
  }

  // Solo la API de administración puede localizar una ficha no publicada.
  public getDocumentoPreviaAdmin$(
    id: number,
    temaId: number | null,
  ): Observable<ModuloTemario[]> {
    return this.getDocumentosAdministracion$({
      skip: 0,
      take: 1,
      searchTerm: '',
      where: { id, ...(temaId === null ? {} : { temaId }) },
    }).pipe(
      map(({ data }) => {
        const doc = data.find(
          (d) =>
            d.id === id && d.tema && (temaId === null || d.tema.id === temaId),
        );
        if (!doc?.tema) return [];
        return [
          {
            id: 0,
            nombre: 'Documentación',
            temas: [
              {
                ...doc.tema,
                descripcion: doc.tema.descripcion ?? '',
                documentos: [
                  {
                    ...doc,
                    isNew: false,
                    isDownloadable: !!doc.url,
                  },
                ],
              },
            ],
          },
        ];
      }),
    );
  }

  public eliminarDocumento$(id: number): Observable<void> {
    return this.delete(`/${id}`) as Observable<void>;
  }

  public descargarDocumento$(id: number): Observable<Blob> {
    return this.http
      .get(`${environment.apiUrl + this.controllerPrefix}/download/${id}`, {
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((response) => {
          if (!response.body) {
            throw new Error('No se pudo descargar el archivo');
          }
          return response.body;
        }),
      );
  }

  public updateDocumento$(payload: {
    id: number;
    identificador?: string;
    descripcion?: string;
    temaId?: number | null;
    isLocked?: boolean;
    requireWatermark?: boolean;
  }) {
    return this.post('/update', payload) as Observable<Documento>;
  }

  public publicarDocumento$(id: number): Observable<{
    id: number;
    isPublicado: boolean;
    alreadyPublished?: boolean;
  }> {
    return this.post(`/${id}/publicar`, {}) as Observable<{
      id: number;
      isPublicado: boolean;
      alreadyPublished?: boolean;
    }>;
  }

  public despublicarDocumento$(
    id: number,
  ): Observable<{ id: number; isPublicado: boolean }> {
    return this.post(`/${id}/despublicar`, {}) as Observable<{
      id: number;
      isPublicado: boolean;
    }>;
  }

  public getDocumentTree$(at?: string): Observable<ModuloTemario[]> {
    const params: { [key: string]: string } = {};
    if (at) {
      params['at'] = at;
    }
    return this.http.get<ModuloTemario[]>(
      `${environment.apiUrl + this.controllerPrefix}/tree`,
      {
        params,
      },
    );
  }

  public markAsSeen$(documentId: number): Observable<{ message: string }> {
    return this.post(`/${documentId}/ack`, {}) as Observable<{
      message: string;
    }>;
  }

  public downloadWithWatermark$(id: number): Observable<Blob> {
    return this.descargarConRevision$(id).pipe(map(({ archivo }) => archivo));
  }

  public descargarConRevision$(
    id: number,
    previaAdmin = false,
  ): Observable<{ archivo: Blob; revision: string | null }> {
    const url = environment.apiUrl + this.controllerPrefix + '/' + id;
    const respuesta = previaAdmin
      ? this.http.get(url + '/previa-pdf', {
          responseType: 'blob',
          observe: 'response',
        })
      : this.http.post(
          url + '/download',
          {},
          {
            responseType: 'blob',
            observe: 'response',
          },
        );
    return respuesta.pipe(
      map((response) => {
        if (!response.body) {
          throw new Error('No se pudo descargar el archivo');
        }
        return {
          archivo: response.body,
          revision: response.headers.get('X-Librillo-Revision'),
        };
      }),
    );
  }

  public createOverride$(
    documentId: number,
    userId: number,
    visibility: string,
  ): Observable<any> {
    return this.post(`/${documentId}/overrides`, { userId, visibility });
  }

  public deleteOverride$(
    documentId: number,
    overrideId: string,
  ): Observable<{ message: string }> {
    return this.delete(`/${documentId}/overrides/${overrideId}`) as Observable<{
      message: string;
    }>;
  }
}
