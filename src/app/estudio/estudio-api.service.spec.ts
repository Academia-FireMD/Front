import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { EstudioApiService } from './estudio-api.service';

describe('HTML del lector R12', () => {
  it('usa la edición publicada en la vista administrativa y conserva la ruta normal del alumno', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(EstudioApiService);
    const http = TestBed.inject(HttpTestingController);
    const recurso = { tipo: 'librillo', documentoId: 46 } as const;
    const url = environment.apiUrl + '/documentos/46/librillo/app';
    api.html(recurso, 'R12', true).subscribe();
    const previa = http.expectOne(url + '?edicion=R12&vista=publicada');
    expect(previa.request.method).toBe('GET');
    previa.flush('<html></html>');
    api.html(recurso, 'R12').subscribe();
    const alumno = http.expectOne(url + '?edicion=R12');
    expect(alumno.request.method).toBe('GET');
    alumno.flush('<html></html>');
    http.verify();
  });

  it('mantiene formato y revisión V2 en metadatos, perfiles y previa editorial', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(EstudioApiService);
    const http = TestBed.inject(HttpTestingController);
    const recurso = { tipo: 'librillo', documentoId: 46 } as const;
    const url = environment.apiUrl + '/documentos/46/librillo/estudio';
    const revision = 'a'.repeat(64);
    const contexto = { formato: 'pdf', revision } as const;
    api.metadata(recurso, contexto).subscribe();
    http.expectOne(url + '?formato=pdf&revision=' + revision).flush({});
    api.htmlV2(recurso, { ...contexto, previa: 'borrador' }).subscribe();
    http
      .expectOne(
        url + '/app?formato=pdf&revision=' + revision + '&vista=borrador',
      )
      .flush('<html></html>');
    api
      .ejecutar(
        recurso,
        { method: 'POST', path: '/guardar', body: { borrado: 4 } },
        'R12',
        'revision-interna',
        contexto,
      )
      .subscribe();
    const guardar = http.expectOne(
      url + '/guardar?formato=pdf&revision=' + revision,
    );
    expect(guardar.request.headers.get('X-Librillo-Contenido')).toBe(
      'revision-interna',
    );
    expect(guardar.request.body).toEqual({ borrado: 4 });
    guardar.flush({});
    api.cuadernoPdf(recurso, contexto).subscribe();
    http
      .expectOne(url + '/cuaderno?formato=pdf&revision=' + revision)
      .flush({});
    http.verify();
  });
});
