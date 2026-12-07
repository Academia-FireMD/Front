import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { EstudioApiService } from './estudio-api.service';
import {
  leerBorradoresPdfClasicos,
  notasCuadernoPdf,
} from './estudio-recuperacion-pdf';

describe('Recuperación del cuaderno PDF clásico', () => {
  const actual = 'a'.repeat(64);
  const anterior = 'b'.repeat(64);
  const datos = {
    generacion: 2,
    partes: [
      {
        pagina: 3,
        base: 1,
        valor: {
          nota: 'Nota para conservar',
          trazos: [{ id: 'trazo-1', puntos: [{ x: 0.1, y: 0.2 }] }],
        },
      },
    ],
  };
  const clave = (usuario: number, documento: number, revision: string) =>
    `librillo-pdf:${usuario}:${documento}:${revision}:borradores`;
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('recupera solo borradores de cuenta y documento; conserva originales y revisiones sin migrar', () => {
    const copia = JSON.stringify(datos);
    localStorage.setItem(clave(3, 46, actual), copia);
    localStorage.setItem(clave(3, 46, anterior), copia);
    localStorage.setItem(clave(33, 46, anterior), copia);
    localStorage.setItem(clave(3, 460, anterior), copia);
    localStorage.setItem(clave(3, 46, 'sha-invalido'), copia);

    expect(leerBorradoresPdfClasicos(localStorage, 3, 46)).toEqual([
      { revision: actual, datos },
      { revision: anterior, datos },
    ]);
    expect(localStorage.length).toBe(5);
    expect(localStorage.getItem(clave(3, 46, actual))).toBe(copia);
    expect(localStorage.getItem(clave(3, 46, anterior))).toBe(copia);
  });

  it('omite borradores vacíos y dañados sin borrar nada, permite consultar las notas completas', () => {
    localStorage.setItem(clave(3, 46, actual), '{');
    localStorage.setItem(
      clave(3, 46, anterior),
      JSON.stringify({ generacion: 0, partes: [] }),
    );
    expect(leerBorradoresPdfClasicos(localStorage, 3, 46)).toEqual([]);
    expect(localStorage.length).toBe(2);
    expect(
      notasCuadernoPdf([...datos.partes, null, { valor: { nota: 1 } }]),
    ).toEqual(['Página 3: Nota para conservar']);
  });

  it('consulta el listado y la copia anterior por GET conservando el contexto PDF autorizado actual', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(EstudioApiService);
    const http = TestBed.inject(HttpTestingController);
    const recurso = { tipo: 'librillo', documentoId: 46 } as const;
    const contexto = { formato: 'pdf', revision: actual } as const;
    const url =
      environment.apiUrl +
      '/documentos/46/librillo/estudio/cuaderno/anteriores';
    const query = '?formato=pdf&revision=' + actual;
    const meta = { revision: anterior, generacion: 2, paginas: 5 };

    api
      .cuadernosPdfAnteriores(recurso, contexto)
      .subscribe((r) => expect(r).toEqual([meta]));
    const lista = http.expectOne(url + query);
    expect(lista.request.method).toBe('GET');
    expect(lista.request.body).toBeNull();
    lista.flush([meta]);

    const detalle = { ...meta, partes: datos.partes };
    api
      .cuadernoPdfAnterior(recurso, contexto, anterior)
      .subscribe((r) => expect(r).toEqual(detalle));
    const peticion = http.expectOne(url + '/' + anterior + query);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.body).toBeNull();
    peticion.flush(detalle);
    http.verify();
  });
});
