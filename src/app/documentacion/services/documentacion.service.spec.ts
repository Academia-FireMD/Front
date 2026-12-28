import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { DocumentosService } from './documentacion.service';

describe('Consulta de previa administrativa', () => {
  let documentos: DocumentosService;
  let http: HttpTestingController;
  const url = environment.apiUrl + '/documentos';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    documentos = TestBed.inject(DocumentosService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('consulta el ID y el tema solicitados por la API administrativa y conserva R12 sin archivo', () => {
    const siguiente = jest.fn();
    documentos.getDocumentoPreviaAdmin$(46, 82).subscribe(siguiente);
    const peticion = http.expectOne(url + '/administracion');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body.where).toEqual({ id: 46, temaId: 82 });
    peticion.flush({
      data: [
        {
          id: 46,
          tema: { id: 82, numero: 5, descripcion: 'Puentes' },
          url: null,
          librillo: { edicion: 'R12', titulo: 'Puentes' },
        },
      ],
    });
    expect(siguiente.mock.calls[0][0][0].temas[0].documentos[0]).toMatchObject({
      id: 46,
      isDownloadable: false,
      librillo: { edicion: 'R12' },
    });
  });

  it('no sustituye un documento con el mismo ID de otro tema', () => {
    const siguiente = jest.fn();
    documentos.getDocumentoPreviaAdmin$(46, 82).subscribe(siguiente);
    http.expectOne(url + '/administracion').flush({
      data: [{ id: 46, tema: { id: 83, numero: 1 } }],
    });
    expect(siguiente).toHaveBeenCalledWith([]);
  });

  it('utiliza la descarga sin seguimiento solo en previa administrativa', () => {
    const archivo = new Blob(['pdf'], { type: 'application/pdf' });
    const previa = jest.fn();
    documentos.descargarConRevision$(46, true).subscribe(previa);
    const peticion = http.expectOne(url + '/46/previa-pdf');
    expect(peticion.request.method).toBe('GET');
    peticion.flush(archivo, { headers: { 'X-Librillo-Revision': 'abc' } });
    expect(previa).toHaveBeenCalledWith({ archivo, revision: 'abc' });

    documentos.descargarConRevision$(46).subscribe();
    const original = http.expectOne(url + '/46/download');
    expect(original.request.method).toBe('POST');
    original.flush(archivo);
  });
});
