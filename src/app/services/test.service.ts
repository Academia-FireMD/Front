import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  PaginatedResult,
  PaginationFilter,
} from '../shared/models/pagination.model';
import {
  Dificultad,
  SeguridadAlResponder,
} from '../shared/models/pregunta.model';
import { Respuesta, Test } from '../shared/models/test.model';
import { ApiBaseService } from './api-base.service';
export interface RegistrarRespuestaDto {
  testId: number;
  preguntaId: number;
  respuestaDada?: number;
  omitida?: boolean;
  seguridad?: SeguridadAlResponder;
  indicePregunta?: number;
  respuestasCandidatas?: number[];
}
export interface GenerarTestDto {
  numPreguntas: number;
  dificultades: Dificultad[];
  temas: Array<number>;
  generarTestDeRepaso: boolean;
  duracion?: number;
  sobreescribir?: boolean;
  ordenSecuencial?: boolean;
}

export type AlcanceRepeticionTest = 'exacto' | 'ajustes';

export interface RepetirTestDto {
  alcance?: AlcanceRepeticionTest;
}

export interface DateRangeDto {
  from: Date; // Campo obligatorio
  to?: Date; // Campo opcional
  temas?: Array<string>;
}

/**
 * Respuesta de `POST /tests/finalizar-test/:id`. Además del test, el backend
 * devuelve `salaDueloCodigo` si el test pertenece a un desafío (duelo), o `null`
 * en tests normales/examen. Se usa para redirigir a la clasificación del desafío.
 */
export interface FinalizarTestResponse {
  salaDueloCodigo?: string | null;
  [key: string]: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class TestService extends ApiBaseService {
  constructor(private http: HttpClient) {
    super(http);
    this.controllerPrefix = '/tests';
  }

  public sendFeedback(dto: {
    preguntaId: number;
    dificultadPercibida: Dificultad;
    comentario: string;
  }) {
    return this.post('/anyadir-feedback', dto);
  }

  public getTestsAlumno$(filter: PaginationFilter) {
    return this.post('/tests-alumno', filter) as Observable<
      PaginatedResult<Test>
    >;
  }

  public getTestsAdmin$(filter: PaginationFilter) {
    return this.post('/tests-admin', filter) as Observable<
      PaginatedResult<Test>
    >;
  }

  public generarTest(dto: GenerarTestDto) {
    return this.post('/start', dto);
  }
  public getTestById(id: number) {
    return this.get('/por-id/' + id) as Observable<Test>;
  }

  public getAllTest() {
    return this.get('');
  }

  public getAllFinishedTest() {
    return this.get('/finished');
  }

  public obtenerFallosCount() {
    return this.get('/obtener-fallos-count') as Observable<number>;
  }

  public obtenerFallos(filter: PaginationFilter) {
    return this.post('/obtener-fallos', filter) as Observable<
      PaginatedResult<Respuesta>
    >;
  }

  public actualizarProgresoTest(dto: RegistrarRespuestaDto) {
    return this.post('/registrar-respuesta', dto);
  }

  public finalizarTest(testId: number): Observable<FinalizarTestResponse> {
    return this.post(
      '/finalizar-test/' + testId,
      {},
    ) as Observable<FinalizarTestResponse>;
  }

  public eliminarTest(idTest: number) {
    return this.delete('/' + idTest);
  }

  public getStats(idTest: number) {
    return this.get('/test-stats/' + idTest);
  }

  public repetirTest(
    idTest: number,
    dto: RepetirTestDto = { alcance: 'exacto' },
  ) {
    return this.post('/repetir/' + idTest, dto) as Observable<Test>;
  }

  public otraTandaConMismosAjustes(idTest: number) {
    return this.repetirTest(idTest, { alcance: 'ajustes' });
  }

  public getStatsByCategory(dto: DateRangeDto) {
    return this.post('/test-stats-by-category', dto);
  }
  public getStatsByCategoryAdmin(dto: DateRangeDto) {
    return this.post('/test-stats-by-category-admin', dto);
  }
}
