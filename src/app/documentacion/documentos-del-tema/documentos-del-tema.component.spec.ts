import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { crearBibliotecaDocumentos } from '../../estudio/previa/temario-librillo';
import { UserService } from '../../services/user.service';
import { DocumentoTemario } from '../../shared/models/documentacion.model';
import { DocumentosService } from '../services/documentacion.service';
import { DocumentosDelTemaComponent } from './documentos-del-tema.component';

describe('Documentos del tema', () => {
  let fixture: ComponentFixture<DocumentosDelTemaComponent>;
  let documento: DocumentoTemario;
  const documentos = {
    markAsSeen$: jest.fn(() => of(null)),
    downloadWithWatermark$: jest.fn(() => of(new Blob())),
  };
  const usuarios = { getCurrentUser$: jest.fn() };
  const toast = {
    warning: jest.fn(),
    info: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [DocumentosDelTemaComponent],
      providers: [
        provideRouter([]),
        { provide: DocumentosService, useValue: documentos },
        { provide: UserService, useValue: usuarios },
        { provide: ToastrService, useValue: toast },
      ],
    });
    documento = {
      id: 145,
      identificador: 'Título del módulo',
      fileName: 'recurso.pdf',
      url: '/recurso-no-usado.pdf',
      esPublico: true,
      creadoPorId: 1,
      creadoEn: new Date(0),
      actualizadoEn: new Date(0),
      isNew: true,
      isDownloadable: true,
      librillo: { edicion: 'R07', titulo: 'Edición revisada' },
    };
    fixture = TestBed.createComponent(DocumentosDelTemaComponent);
    fixture.componentRef.setInput('temaId', 47);
    fixture.componentRef.setInput('documentos', [documento]);
    fixture.componentRef.setInput('librillosActivos', true);
  });

  const vistaUnica = '/app/librillos?tema=47&doc=145&vista=librillo';
  const q = <T extends Element = HTMLAnchorElement>(selector: string) =>
    fixture.nativeElement.querySelector(selector) as T;

  it('mantiene el enlace al acordeón legacy sin acceso al Temario', () => {
    fixture.detectChanges();
    expect(q('#librillo-doc-145').getAttribute('href')).toBe(
      '/app/documentacion/alumno/librillo/145?tema=47',
    );
  });

  it('con acceso al Temario, «Abrir Librillo» lleva a la vista única y no hay otro botón igual', () => {
    fixture.componentRef.setInput('librilloTemarioActivo', true);
    fixture.detectChanges();
    expect(q('#librillo-doc-145').getAttribute('href')).toBe(vistaUnica);
    expect(q('.tema-librillo')).toBeNull();

    documento.librillo = null;
    fixture.componentRef.setInput('documentos', [{ ...documento }]);
    fixture.detectChanges();
    expect(q('#librillo-doc-145')).toBeNull();
    expect(q('.tema-librillo')).not.toBeNull();
  });

  it.each([
    ['preparado con PDF', { edicion: 'R12', titulo: 'Estatutos' }],
    ['de otra edición', { edicion: 'R07', titulo: 'Estatutos' }],
    ['sin preparar', null],
  ])(
    'en un documento %s, nombre y botón principal hacen lo mismo',
    async (_, librillo) => {
      documento.librillo = librillo;
      fixture.componentRef.setInput('modoTemario', true);
      fixture.detectChanges();
      const nombre = q('a.doc-info');
      const principal = q('.librillo-principal');
      expect(nombre.getAttribute('href')).toBe(vistaUnica);
      expect(principal.getAttribute('href')).toBe(vistaUnica);
      expect(principal.textContent?.trim()).toBe('Empezar');
      expect(fixture.nativeElement.textContent).not.toContain('PDF original');
      expect(fixture.nativeElement.textContent).not.toContain('R12');
      expect(q('.descarga-biblioteca')).not.toBeNull();
      const abrir = jest.fn();
      fixture.componentInstance.abrirLibrillo.subscribe(abrir);
      nombre.click();
      principal.click();
      expect(abrir.mock.calls).toEqual([[145], [145]]);
      await fixture.whenStable();
      expect(documentos.markAsSeen$).toHaveBeenCalledWith(145);
      expect(documento.isNew).toBe(false);
    },
  );

  it('usa el título del Librillo en la ficha y en los textos accesibles, con cifras en lugar de la descripción', () => {
    documento.descripcion = 'Doc. Original';
    documento.librillo = { edicion: 'R12', titulo: 'Estatutos' };
    fixture.componentRef.setInput('modoTemario', true);
    fixture.componentRef.setInput('conteos', {
      145: { hojas: 19, preguntas: 219, tarjetas: 161, datos: 81 },
    });
    fixture.detectChanges();
    expect(q('a.doc-info').getAttribute('aria-label')).toBe('Estatutos');
    expect(q('.librillo-principal').getAttribute('aria-label')).toBe(
      'Empezar: Estatutos',
    );
    expect(fixture.nativeElement.textContent).toContain(
      '19 hojas · 219 preguntas · 161 tarjetas · 81 datos',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Doc. Original');

    fixture.componentRef.setInput(
      'biblioteca',
      crearBibliotecaDocumentos([
        {
          id: 1,
          nombre: 'Normativa',
          temas: [
            {
              id: 47,
              numero: 47,
              descripcion: 'Tema',
              documentos: [documento],
            },
          ],
        },
      ]),
    );
    fixture.componentRef.setInput('resumenesR12', {
      145: { hoja: 2, hojas: 19, contestadas: 3, preguntas: 219 },
    });
    fixture.detectChanges();
    expect(q('.librillo-principal').textContent?.trim()).toBe('Continuar');
    expect(fixture.nativeElement.textContent).toContain('Hoja 2 de 19');
  });

  it('no deja la ficha cargando sin cifras ni las muestra fuera de los preparados', () => {
    documento.librillo = { edicion: 'R12', titulo: 'Estatutos' };
    fixture.componentRef.setInput('modoTemario', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Cargando');
    expect(q('.librillo-principal')).not.toBeNull();

    documento.librillo = null;
    documento.descripcion = 'Versión ampliada';
    fixture.componentRef.setInput('documentos', [{ ...documento }]);
    fixture.componentRef.setInput('conteos', {
      145: { hojas: 19, preguntas: 219, tarjetas: 161, datos: 81 },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('219 preguntas');
    expect(fixture.nativeElement.textContent).toContain('Versión ampliada');
  });

  it('señala los que tienen preguntas y solo ofrece descargar los publicados', () => {
    const preparado = {
      ...documento,
      isLocked: true,
      librillo: { edicion: 'R12' as const, titulo: 'Estatutos' },
    };
    const sinPublicar = { ...preparado, id: 146, isDownloadable: false };
    const soloPdf = { ...documento, id: 147, librillo: null };
    const lista = [preparado, sinPublicar, soloPdf];
    fixture.componentRef.setInput('documentos', lista);
    fixture.componentRef.setInput('modoTemario', true);
    fixture.componentRef.setInput(
      'biblioteca',
      crearBibliotecaDocumentos([
        {
          id: 1,
          nombre: 'Normativa',
          temas: [
            { id: 47, numero: 47, descripcion: 'Tema', documentos: lista },
          ],
        },
      ]),
    );
    fixture.detectChanges();
    const ficha = (id: number) =>
      q(`#temario-doc-${id}`).closest('.documento-item')!;
    const vista = (id: number) => ({
      etiqueta: ficha(id).querySelector('.badge-librillo')?.textContent?.trim(),
      leida: q(`#temario-doc-${id}`)
        .getAttribute('aria-describedby')!
        .split(' ')
        .includes(`biblioteca-preguntas-${id}`),
      abre: !!ficha(id).querySelector('.librillo-principal'),
      descarga: !!ficha(id).querySelector('.descarga-biblioteca'),
      candadoRojo: !!ficha(id).querySelector('.pi-lock.text-red-500'),
    });
    const etiqueta = 'Librillo con preguntas';
    const comun = { abre: true, candadoRojo: false };
    expect(vista(145)).toEqual({
      ...comun,
      etiqueta,
      leida: true,
      descarga: true,
    });
    expect(vista(146)).toEqual({
      ...comun,
      etiqueta,
      leida: true,
      descarga: false,
    });
    expect(vista(147)).toEqual({
      ...comun,
      etiqueta: undefined,
      leida: false,
      descarga: true,
    });
  });

  it('abre un preparado sin PDF y no muestra una descarga inexistente', () => {
    documento.isDownloadable = false;
    documento.url = null as unknown as string;
    documento.fileName = null;
    documento.librillo = { edicion: 'R12', titulo: 'Edición' };
    fixture.componentRef.setInput('modoTemario', true);
    fixture.detectChanges();
    expect(q('a.doc-info').getAttribute('href')).toBe(vistaUnica);
    expect(q('.librillo-principal')).not.toBeNull();
    expect(q('.descarga-biblioteca')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain(
      'Documento bloqueado',
    );
  });

  it('solo abre lo que se puede abrir; Word se descarga desde su título', async () => {
    documento.librillo = null;
    documento.isLocked = true;
    const word = { ...documento, id: 146, fileName: 'ficha.DOCX' };
    const bloqueado = { ...documento, id: 147, isDownloadable: false };
    fixture.componentRef.setInput('documentos', [documento, word, bloqueado]);
    fixture.componentRef.setInput('modoTemario', true);
    fixture.componentRef.setInput('librillosActivos', false);
    fixture.detectChanges();
    const descargar = jest
      .spyOn(fixture.componentInstance, 'descargarDocumentoAlumno')
      .mockResolvedValue();
    const abrir = jest.fn();
    fixture.componentInstance.abrirLibrillo.subscribe(abrir);
    expect(q('a#temario-doc-145')).not.toBeNull();
    expect(q('a#temario-doc-147')).toBeNull();
    expect(q('button#temario-doc-147')).toBeNull();
    expect(
      fixture.nativeElement.querySelectorAll('.librillo-principal'),
    ).toHaveLength(1);
    q<HTMLButtonElement>('button#temario-doc-146').click();
    expect(descargar).toHaveBeenCalledWith(word);
    expect(abrir).not.toHaveBeenCalled();
  });

  it('descarga el blob autorizado con el nombre del tema y actualiza el acuse', async () => {
    documento.fileName = 'original.docx';
    const crear = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const revocar = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const crearUrl = jest.fn(() => 'blob:temario');
    const revocarUrl = jest.fn();
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('Título del módulo.docx');
        expect(this.href).toBe('blob:temario');
      });
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: crearUrl,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revocarUrl,
    });
    try {
      await fixture.componentInstance.descargarDocumentoAlumno(documento);
      expect(documentos.markAsSeen$).toHaveBeenCalledWith(145);
      expect(documentos.downloadWithWatermark$).toHaveBeenCalledWith(145);
      expect(crearUrl).toHaveBeenCalledWith(expect.any(Blob));
      expect(click).toHaveBeenCalledTimes(1);
      expect(revocarUrl).toHaveBeenCalledWith('blob:temario');
      expect(documento.isNew).toBe(false);
    } finally {
      click.mockRestore();
      if (crear) Object.defineProperty(URL, 'createObjectURL', crear);
      else Reflect.deleteProperty(URL, 'createObjectURL');
      if (revocar) Object.defineProperty(URL, 'revokeObjectURL', revocar);
      else Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });

  it('exige nombre, apellidos y DNI antes de descargar un archivo con marca', async () => {
    documento.requireWatermark = true;
    usuarios.getCurrentUser$.mockReturnValue(
      of({ nombre: 'Ana', apellidos: 'López' }),
    );
    await fixture.componentInstance.descargarDocumentoAlumno(documento);
    expect(toast.error).toHaveBeenCalled();
    expect(documentos.markAsSeen$).not.toHaveBeenCalled();
    expect(documentos.downloadWithWatermark$).not.toHaveBeenCalled();
  });
});
