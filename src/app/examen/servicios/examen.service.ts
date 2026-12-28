import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { CompraFiscalService } from '../../compras/compra-fiscal.service';
import { importeConfirmadoEnCentimos } from '../../compras/importe-confirmado.util';
import { ApiBaseService } from '../../services/api-base.service';
import {
  PaginatedResult,
  PaginationFilter,
} from '../../shared/models/pagination.model';
import { Pregunta } from '../../shared/models/pregunta.model';
import {
  ComprarSimulacroCofResponse,
  ComprarSimulacroCofDto,
  Examen,
  ImpugnacionesExamen,
  SimulacroTienda,
} from '../models/examen.model';

export interface OpcionesCompraSimulacro {
  /** Reintento enviado previamente: dejar que Server resuelva antes de pedir ficha. */
  omitirLecturaFiscalInicial?: boolean;
  /** Se ejecuta inmediatamente antes de crear/enviar el POST. */
  antesDeEnviar?: () => void;
}

@Injectable({
  providedIn: 'root',
})
export class ExamenesService extends ApiBaseService {
  constructor(
    private http: HttpClient,
    private compraFiscal: CompraFiscalService,
  ) {
    super(http);
    this.controllerPrefix = '/examenes';
  }

  public anyadirPreguntasAcademia$(examenId: number): Observable<any> {
    return this.post(
      `/${examenId}/anyadir-preguntas-academia`,
      {},
    ) as Observable<any>;
  }

  public importarPreguntasExcelAlExamen$(
    examenId: number,
    formData: FormData,
  ): Observable<{ message: string; creadas: number }> {
    return this.post(
      `/${examenId}/importar-preguntas-excel`,
      formData,
    ) as Observable<{ message: string; creadas: number }>;
  }

  public nextPregunta(
    examenId: string,
    preguntaId: string,
  ): Observable<Pregunta> {
    return this.get(`/next/${examenId}/${preguntaId}`) as Observable<Pregunta>;
  }

  public prevPregunta(
    examenId: string,
    preguntaId: string,
  ): Observable<Pregunta> {
    return this.get(`/prev/${examenId}/${preguntaId}`) as Observable<Pregunta>;
  }

  public nextPreguntaForward(
    examenId: string,
    preguntaId: string,
  ): Observable<Pregunta> {
    return this.get(
      `/next-forward/${examenId}/${preguntaId}`,
    ) as Observable<Pregunta>;
  }

  public prevPreguntaForward(
    examenId: string,
    preguntaId: string,
  ): Observable<Pregunta> {
    return this.get(
      `/prev-forward/${examenId}/${preguntaId}`,
    ) as Observable<Pregunta>;
  }

  public updatePreguntaReservaStatus$(
    examenId: number,
    preguntaId: number,
    esReserva: boolean,
  ): Observable<any> {
    return this.put(`/${examenId}/preguntas/${preguntaId}/reserva`, {
      esReserva,
    }) as Observable<any>;
  }

  // Métodos para administradores
  public getExamenes$(
    pagination: PaginationFilter,
  ): Observable<PaginatedResult<Examen>> {
    return this.post('/listar', pagination) as Observable<
      PaginatedResult<Examen>
    >;
  }

  public getExamenById$(id: number): Observable<Examen> {
    return this.get(`/${id}`) as Observable<Examen>;
  }

  public getSimulacroById$(id: number): Observable<Examen> {
    return this.get(`/simulacro/${id}`) as Observable<Examen>;
  }

  public getSimulacroResultados$(idExamen: number): Observable<any> {
    return this.get(`/simulacro/${idExamen}/resultados`);
  }

  public createExamen$(examen: any): Observable<Examen> {
    return this.post('/crear', examen) as Observable<Examen>;
  }

  public updateExamen$(id: number, examen: any): Observable<Examen> {
    return this.put(`/${id}`, examen) as Observable<Examen>;
  }

  public deleteExamen$(id: number): Observable<any> {
    return this.delete(`/${id}`) as Observable<any>;
  }

  public publicarExamen$(id: number): Observable<Examen> {
    return this.post(`/${id}/publicar`, {}) as Observable<Examen>;
  }

  public archivarExamen$(id: number): Observable<Examen> {
    return this.post(`/${id}/archivar`, {}) as Observable<Examen>;
  }

  public addPreguntasToExamen$(
    examenId: number,
    preguntaIds: number[],
    esReserva: boolean = false,
  ): Observable<any> {
    return this.post(`/${examenId}/preguntas`, {
      preguntaIds,
      esReserva,
    }) as Observable<any>;
  }

  public removePreguntasFromExamen$(
    examenId: number,
    preguntaIds: number[],
  ): Observable<any> {
    return this.post(`/${examenId}/eliminar-preguntas`, {
      preguntaIds,
    }) as Observable<any>;
  }

  // Métodos para alumnos
  public getExamenesDisponibles$(
    pagination: PaginationFilter,
  ): Observable<PaginatedResult<Examen>> {
    return this.post('/disponibles', pagination) as Observable<
      PaginatedResult<Examen>
    >;
  }

  public startExamen$(examenId: number): Observable<any> {
    return this.post(`/iniciar/${examenId}`, {}) as Observable<any>;
  }

  public getProgresoExamenColaborativo$(examenId: number): Observable<any> {
    return this.get(`/colaborativo/${examenId}/progreso`) as Observable<any>;
  }

  public getExamenesColaborativosActivos$(): Observable<any[]> {
    return this.get('/colaborativos-activos') as Observable<any[]>;
  }

  public updatePreguntasOrder$(examenId: number, preguntaIds: number[]) {
    return this.put(`/${examenId}/preguntas/order`, {
      preguntaIds,
    }) as Observable<any>;
  }

  public downloadExamenWithFilename$(
    id: number,
    examenName: string,
    conSoluciones: boolean = false,
  ): Observable<{ blob: Blob; filename: string }> {
    return this.http
      .get(
        `${environment.apiUrl}${this.controllerPrefix}/download-word/${id}?conSoluciones=${conSoluciones}`,
        {
          observe: 'response',
          responseType: 'blob',
        },
      )
      .pipe(
        map((response) => {
          // Extraer el nombre del archivo del header Content-Disposition
          const contentDisposition =
            response.headers.get('Content-Disposition') || '';

          // Asegurarse de que el nombre del archivo esté correctamente formateado para HTTP
          const safeFilename = examenName.replace(/ /g, '_').toLowerCase();
          let filename = `${safeFilename}_${conSoluciones ? 'con_soluciones_' : ''}${+new Date()}.docx`;

          // Intentar extraer el nombre del archivo con diferentes patrones
          const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
          const matches = filenameRegex.exec(contentDisposition);
          if (matches != null && matches[1]) {
            filename = matches[1].replace(/['"]/g, '');
            // Decodificar el nombre del archivo si está codificado
            try {
              filename = decodeURIComponent(filename);
            } catch (e) {
              console.warn('Error al decodificar el nombre del archivo', e);
            }
          }

          return {
            blob: response.body as Blob,
            filename: filename,
          };
        }),
      );
  }

  /**
   * Verifica el código de acceso para un simulacro
   * @param examenId ID del examen
   * @param codigo Código de acceso
   * @returns Observable<boolean> True si el código es válido
   */
  public verificarCodigoAcceso$(
    examenId: number,
    codigo: string,
  ): Observable<boolean> {
    return this.post(`/verificar-codigo/${examenId}`, { codigo });
  }

  /**
   * Inicia un examen con código de acceso
   * @param examenId ID del examen
   * @param codigo Código de acceso (opcional)
   * @returns Observable con el test creado
   */
  public startSimulacro$(examenId: number, codigo?: string): Observable<any> {
    return this.post(`/start-simulacro/${examenId}`, { codigo });
  }

  public impugnarPregunta$(
    examenId: number,
    preguntaId: number,
    impugnada: boolean,
    motivoImpugnacion?: string,
  ) {
    return this.post(`/${examenId}/preguntas/${preguntaId}/impugnar`, {
      impugnada,
      motivoImpugnacion,
    });
  }

  /** El fallo lo pinta el propio bloque con «Reintentar», sin toast. */
  public getImpugnaciones$(examenId: number): Observable<ImpugnacionesExamen> {
    return this.get(
      `/${examenId}/impugnaciones`,
      true,
    ) as Observable<ImpugnacionesExamen>;
  }

  public mantenerPregunta$(
    examenId: number,
    preguntaId: number,
  ): Observable<{ resueltas: number }> {
    return this.post(
      `/${examenId}/preguntas/${preguntaId}/impugnaciones/mantener`,
      {},
    ) as Observable<{ resueltas: number }>;
  }

  public impugnarPreguntaDesdeTest$(
    testId: number,
    preguntaId: number,
    motivoImpugnacion: string,
  ) {
    return this.post(`/tests/${testId}/preguntas/${preguntaId}/impugnar`, {
      motivoImpugnacion,
    });
  }

  public getExamenesRealizados$(
    pagination: PaginationFilter,
  ): Observable<PaginatedResult<any>> {
    return this.post('/realizados', pagination) as Observable<
      PaginatedResult<any>
    >;
  }

  /**
   * Obtiene las preguntas colaborativas creadas por los alumnos para un examen
   * @param examenId ID del examen
   * @returns Observable con las preguntas colaborativas
   */
  public getPreguntasColaborativas$(examenId: number): Observable<any[]> {
    return this.get(`/${examenId}/preguntas-colaborativas`) as Observable<
      any[]
    >;
  }

  /**
   * Obtiene productos de WooCommerce que son simulacros
   * @returns Observable con la lista de productos simulacro
   */
  public getWooCommerceSimulacros$(): Observable<any[]> {
    return this.http.get<any[]>(
      `${environment.apiUrl}/woocommerce/products/simulacros`,
    );
  }

  /**
   * Verifica si el usuario tiene acceso a un simulacro por consumible
   * @param examenId ID del examen
   * @returns Observable con información de acceso
   */
  public verificarAccesoSimulacro$(examenId: number): Observable<{
    tieneAcceso: boolean;
    necesitaCodigo: boolean;
    consumible?: any;
    examen?: any;
  }> {
    return this.get(
      `/verificar-acceso-simulacro/${examenId}`,
    ) as Observable<any>;
  }

  /**
   * Compra in-app de un simulacro por COF (1-clic). El `idempotencyKey` lo
   * genera el front (uno por click) para que un retry de la misma compra no
   * doble-cobre. Misma forma de respuesta que la compra de cursos.
   */
  public comprarSimulacroCof$(
    examenId: number,
    idempotencyKey: string,
    importeConfirmado: number,
    opciones: OpcionesCompraSimulacro = {},
  ): Observable<ComprarSimulacroCofResponse> {
    const importe = importeConfirmadoEnCentimos(importeConfirmado);
    if (
      importe === null ||
      !/^simulacro_v2_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idempotencyKey,
      )
    ) {
      return throwError(
        () => new Error('El intento de compra del simulacro no es válido.'),
      );
    }
    const dto: ComprarSimulacroCofDto = {
      idempotencyKey,
      importeConfirmado: importe,
    };
    const comprar = () => {
      opciones.antesDeEnviar?.();
      return this.http.post<ComprarSimulacroCofResponse>(
        `${environment.apiUrl}/examenes/comprar-simulacro-cof/${examenId}`,
        dto,
        { withCredentials: true },
      );
    };
    return this.compraFiscal.ejecutarConDatosFiscales(comprar, undefined, {
      omitirLecturaInicial: opciones.omitirLecturaFiscalInicial,
    });
  }

  /**
   * Tienda de simulacros: lista los simulacros comprables para el alumno (con
   * precio y estado de acceso INCLUIDO/COMPRADO/COMPRABLE).
   */
  public listarSimulacrosTienda$(): Observable<SimulacroTienda[]> {
    return this.get('/simulacros/tienda') as Observable<SimulacroTienda[]>;
  }

  /**
   * Busca un simulacro por SKU (sin consumir)
   * @param sku SKU del producto WooCommerce
   * @returns Observable con el examen encontrado
   */
  public buscarSimulacroPorSku$(sku: string): Observable<{
    examen: {
      id: number;
      titulo: string;
      descripcion: string;
      duracion: number;
      codigoAcceso?: string;
    };
    consumible: { id: number; sku: string };
    message: string;
  }> {
    return this.post('/buscar-simulacro-por-sku', { sku }) as Observable<any>;
  }

  /**
   * Elimina todos los intentos de alumnos de un examen
   * @param examenId ID del examen
   * @returns Observable con el resultado de la eliminación
   */
  public eliminarIntentosExamen$(examenId: number): Observable<{
    message: string;
    intentosEliminados: number;
  }> {
    return this.delete(`/${examenId}/intentos`) as Observable<any>;
  }

  /**
   * Elimina un intento individual de un alumno
   * @param testId ID del test a eliminar
   * @returns Observable con el resultado de la eliminación
   */
  public eliminarIntentoIndividual$(testId: number): Observable<{
    message: string;
    alumno: string;
    examen: string;
  }> {
    return this.delete(`/intentos/${testId}`) as Observable<any>;
  }
}
