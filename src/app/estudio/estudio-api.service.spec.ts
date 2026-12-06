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
});
