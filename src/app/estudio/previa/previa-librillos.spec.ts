import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  provideHttpClientTesting,
  HttpTestingController,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RouterTestingHarness } from '@angular/router/testing';
import { ToastrService } from 'ngx-toastr';
import { firstValueFrom, Observable, of, throwError } from 'rxjs';
import { DocumentosService } from '../../documentacion/services/documentacion.service';
import { AppConfigService } from '../../services/app-config.service';
import { AuthService } from '../../services/auth.service';
import { TemaService } from '../../services/tema.service';
import { UserService } from '../../services/user.service';
import { DocumentoTemario } from '../../shared/models/documentacion.model';
import { ModuloApp } from '../../shared/models/modulo-app.enum';
import { Rol } from '../../shared/models/user.model';
import {
  previaAdminResolver,
  previaLibrillosGuard,
  edicionEnLibrilloGuard,
} from './previa-librillos.guard';
import { environment } from '../../../environments/environment';
import { Store } from '@ngrx/store';
import { SuscripcionTipo } from '../../shared/models/subscription.model';
import { PreviaLibrillosPdfComponent } from './previa-librillos-pdf.component';
import { PreviaLibrillosComponent } from './previa-librillos.component';
import {
  CanDeactivateFn,
  convertToParamMap,
  DefaultUrlSerializer,
  provideRouter,
  Router,
} from '@angular/router';
import {
  parametrosPracticaLibrillo,
  parametrosVistaLibrillo,
  retornoDeEdicionInteractiva,
  retornoDePracticaLibrillo,
  temaDePracticaLibrillo,
} from './previa-librillos';

describe('Navegación de práctica desde el Librillo', () => {
  const url = new DefaultUrlSerializer();

  it('recupera el tema y documento de cualquier tema del banco', () => {
    const tema = temaDePracticaLibrillo(
      convertToParamMap({
        desdeLibrillo: '309',
        documentoLibrillo: '987',
        volver: '/externo',
      }),
      true,
    );
    expect(tema).toEqual({ id: 309, documentoId: 987 });
    expect(parametrosPracticaLibrillo(tema)).toEqual({
      desdeLibrillo: 309,
      documentoLibrillo: 987,
    });
    expect(parametrosVistaLibrillo(tema!)).toEqual({ tema: 309, doc: 987 });
  });

  it('conserva la vuelta de prácticas abiertas antes del cambio', () => {
    const resultado = url.parse(
      '/app/test/alumno/stats-test-flashcard/234?desdeLibrillo=estatutos',
    );
    expect(retornoDePracticaLibrillo(resultado, true)).toEqual({
      id: 47,
      documentoId: 145,
    });
  });

  it('permite practicar temas que todavía no tienen documento', () => {
    const resultado = url.parse(
      '/app/test/alumno/stats-test/123?desdeLibrillo=309',
    );
    expect(retornoDePracticaLibrillo(resultado, true)).toEqual({ id: 309 });
  });

  it('limita el retorno a prácticas del campus, con un tema numérico válido', () => {
    const perfil = url.parse('/app/profile?desdeLibrillo=309');
    const ruta = url.parse('/app/test/alumno/realizar-test?desdeLibrillo=309');
    expect(retornoDePracticaLibrillo(perfil, true)).toBeUndefined();
    expect(retornoDePracticaLibrillo(ruta, false)).toBeUndefined();
    expect(
      temaDePracticaLibrillo(
        convertToParamMap({ desdeLibrillo: '309/externo' }),
        true,
      ),
    ).toBeUndefined();
    expect(
      temaDePracticaLibrillo(convertToParamMap({ desdeLibrillo: '0' }), true),
    ).toBeUndefined();
  });
});

describe('Retorno de la edición interactiva R07', () => {
  it.each([undefined, 'librillos', 'mis-documentos'])(
    'vuelve a Mis documentos en staging desde el origen %s',
    (desde) => {
      const params = convertToParamMap({
        desde,
        tema: '47',
        vista: 'librillo',
        doc: '999',
      });
      expect(retornoDeEdicionInteractiva(params, '145', true)).toEqual({
        ruta: '/app/librillos',
        parametros: { tema: null, doc: null, vista: 'documentos' },
      });
    },
  );

  it('mantiene la vuelta al acordeón fuera de staging', () => {
    const legacy = convertToParamMap({ tema: '47', vista: 'librillo' });
    expect(retornoDeEdicionInteractiva(legacy, '145', false)).toEqual({
      ruta: '/app/documentacion/alumno',
      parametros: { tema: 47, doc: 145 },
    });
  });
});

jest.mock('../fuentes-r12/fuentes.frame', () => ({
  __esModule: true,
  default: '@font-face { font-family: Open Sans; }',
}));

jest.mock('./previa-librillos-pdf.component', () => {
  const { Component, Input } = jest.requireActual('@angular/core');

  @Component({
    selector: 'app-previa-librillos-pdf',
    standalone: true,
    template: 'Lector PDF',
  })
  class PdfPrueba {
    @Input() documento!: DocumentoTemario;
    @Input() previaAdmin = false;
    @Input() vistaLibrillo = false;
    readonly guardarAntesDeSalir = jest.fn(async () => true);
    readonly estadoGuardadoAlSalir = jest.fn(() => 'guardado');
  }

  return { PreviaLibrillosPdfComponent: PdfPrueba };
});

jest.mock('../estudio-workspace.component', () => {
  const { Component, Input, Output, EventEmitter } =
    jest.requireActual('@angular/core');
  @Component({
    selector: 'app-estudio-workspace',
    standalone: true,
    template: 'Lector R12',
  })
  class WorkspacePrueba {
    @Input() documentoIntegrado!: number;
    @Input() previaAdmin = false;
    @Input() tituloIntegrado?: string;
    @Input() formatoIntegrado = 'r12';
    @Input() accionesExtra: readonly string[] = [];
    @Output() accionDocumentoR12 = new EventEmitter();
    @Output() pdfClasico = new EventEmitter();
    @Output() navegacionR12 = new EventEmitter();
    readonly url = () => null;
    readonly logoInternoDisponible = jest.fn(() => false);
    readonly guardarAntesDeSalir = jest.fn(async () => undefined);
  }
  return { EstudioWorkspaceComponent: WorkspacePrueba };
});

describe('Navegación del Temario', () => {
  const tema = { id: 9, numero: 9, descripcion: 'Reglamento' };
  const doc: DocumentoTemario = {
    id: 21,
    identificador: 'Material de prueba',
    fileName: 'material.pdf',
    url: '',
    esPublico: true,
    creadoPorId: 1,
    creadoEn: new Date(0),
    actualizadoEn: new Date(0),
    isNew: false,
    isDownloadable: true,
  };
  const otro = { ...doc, id: 22, identificador: 'Otro material' };
  const arbol = [
    {
      id: 1,
      nombre: 'Normativa',
      temas: [{ ...tema, documentos: [doc, otro] }],
    },
  ];
  const getAllTemas$ = jest.fn(() => of([tema]));
  const getDocumentTree$ = jest.fn(() => of(arbol));
  const getDocumentoPreviaAdmin$ = jest.fn(
    (_doc: number, _tema: number | null) => of(arbol),
  );
  const getUserProfile$ = jest.fn(() => of({ suscripciones: [] }));
  let rol = Rol.ALUMNO;
  let r12Activo = false;
  let pdfInteractivo = false;
  let sesionSub: unknown = null;
  const warning = jest.fn();
  const ruta = '/app/librillos';

  function visor(harness: RouterTestingHarness) {
    return harness.routeDebugElement?.query(
      By.directive(PreviaLibrillosPdfComponent),
    )?.componentInstance;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    rol = Rol.ALUMNO;
    r12Activo = false;
    pdfInteractivo = false;
    sesionSub = null;
    @Component({ standalone: true, template: 'Gestión de documentación' })
    class Gestion {}
    const guardar: CanDeactivateFn<PreviaLibrillosComponent> = (
      componente,
      _ruta,
      _actual,
      siguiente,
    ) => componente.guardarAntesDeSalir(siguiente.url);
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: 'app/librillos',
            component: PreviaLibrillosComponent,
            canActivate: [previaLibrillosGuard],
            resolve: { previaAdmin: previaAdminResolver },
            canDeactivate: [guardar],
            runGuardsAndResolvers: 'paramsOrQueryParamsChange',
          },
          { path: 'app/documentacion', component: Gestion },
        ]),
        { provide: TemaService, useValue: { getAllTemas$ } },
        {
          provide: DocumentosService,
          useValue: {
            getDocumentTree$,
            getDocumentoPreviaAdmin$,
            markAsSeen$: () => of(null),
          },
        },
        {
          provide: AuthService,
          useValue: {
            currentIdentity$: of(null),
            sessionSnapshot: () => ({
              sub: sesionSub,
              authenticated: true,
              isImpersonating: false,
            }),
            isSessionCurrent: () => true,
          },
        },
        {
          provide: UserService,
          useValue: { getUserProfile$, getCurrentUser$: () => of({ rol }) },
        },
        {
          provide: AppConfigService,
          useValue: {
            estadoModulos: () => ({
              [ModuloApp.DOCUMENTACION]: true,
              [ModuloApp.LIBRILLOS]: r12Activo,
            }),
            isModuloHabilitado: (m: ModuloApp) =>
              m === ModuloApp.DOCUMENTACION ||
              (m === ModuloApp.LIBRILLOS && r12Activo) ||
              (m === ModuloApp.LIBRILLO_PDF_INTERACTIVO && pdfInteractivo),
          },
        },
        { provide: ToastrService, useValue: { warning } },
      ],
    });
  });

  it.each([Rol.ADMIN, Rol.SUPERADMIN])(
    'abre el mismo enlace compartido en previa %s sin cargar perfil, árbol o banco de alumno',
    async (rolAdmin) => {
      rol = rolAdmin;
      const puentes = { ...doc, id: 46, identificador: 'Puentes', temaId: 82 };
      getDocumentoPreviaAdmin$.mockReturnValueOnce(
        of([
          {
            id: 1,
            nombre: 'Construcción',
            temas: [
              {
                id: 82,
                numero: 5,
                descripcion: 'Puentes',
                documentos: [puentes],
              },
            ],
          },
        ]),
      );
      const enlace = ruta + '?tema=82&doc=46&vista=librillo&pagina=4';
      const harness = await RouterTestingHarness.create(enlace);
      const componente = harness.routeDebugElement!
        .componentInstance as PreviaLibrillosComponent;
      expect(TestBed.inject(Router).url).toBe(enlace);
      expect(componente.previaAdmin()).toBe(true);
      expect(componente.seleccion().documento?.id).toBe(46);
      expect(componente.lectorPdfActivo()).toBe(true);
      expect(componente.practicaDisponible()).toBe(false);
      expect(componente.parametrosPractica()).toBeUndefined();
      expect(getDocumentoPreviaAdmin$).toHaveBeenCalledWith(46, 82);
      expect(getUserProfile$).not.toHaveBeenCalled();
      expect(getDocumentTree$).not.toHaveBeenCalled();
      expect(getAllTemas$).not.toHaveBeenCalled();
      const http = TestBed.inject(HttpTestingController);
      http.expectNone((request) => request.url.includes('/practica'));
      for (const request of http.match((request) =>
        /\/(preguntas|flashcards)$/.test(request.url),
      )) {
        expect(request.request.body.where.temaId).toBe(82);
        request.flush({ data: [], pagination: { count: 0 } });
      }
      await componente.volverABiblioteca();
      expect(TestBed.inject(Router).url).toBe('/app/documentacion?temaId=82');
    },
  );

  it('mantiene la gestión para admin sin documento', async () => {
    rol = Rol.ADMIN;
    await RouterTestingHarness.create(ruta + '?tema=82');
    expect(TestBed.inject(Router).url).toBe('/app/documentacion?temaId=82');
    expect(getDocumentoPreviaAdmin$).not.toHaveBeenCalled();
  });

  it('selecciona la previa R12 administrativa y conserva el documento al cambiar de página', async () => {
    rol = Rol.ADMIN;
    r12Activo = true;
    const r12 = {
      ...doc,
      id: 46,
      isDownloadable: false,
      librillo: { edicion: 'R12', titulo: 'Puentes R12' },
    };
    getDocumentoPreviaAdmin$.mockReturnValueOnce(
      of([
        {
          id: 1,
          nombre: 'Construcción',
          temas: [
            { id: 82, numero: 5, descripcion: 'Puentes', documentos: [r12] },
          ],
        },
      ]),
    );
    const enlace = ruta + '?tema=82&doc=46&vista=librillo';
    const harness = await RouterTestingHarness.create(enlace + '&pagina=4');
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    expect(componente.lectorR12Activo()).toBe(true);
    expect(componente.lectorPdfActivo()).toBe(false);
    expect(componente.recursosMontados()).toEqual(['82:46:r12:4']);
    expect(
      harness.routeNativeElement?.querySelector('h1')?.textContent,
    ).toContain('Puentes R12');
    await harness.navigateByUrl(enlace + '&pagina=5');
    expect(componente.seleccion().documento?.id).toBe(46);
    expect(componente.recursosMontados()).toEqual(['82:46:r12:5']);
    expect(getDocumentoPreviaAdmin$).toHaveBeenCalledTimes(1);
    expect(getDocumentTree$).not.toHaveBeenCalled();
  });

  it('abre Puentes al alumno autorizado y permite volver si no pertenece a su catálogo', async () => {
    const puentes = { ...doc, id: 46, identificador: 'Puentes' };
    getDocumentTree$.mockReturnValueOnce(
      of([
        {
          id: 1,
          nombre: 'Construcción',
          temas: [
            {
              id: 82,
              numero: 5,
              descripcion: 'Puentes',
              documentos: [puentes],
            },
          ],
        },
      ]),
    );
    const enlace = ruta + '?tema=82&doc=46&vista=librillo';
    const harness = await RouterTestingHarness.create(enlace);
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    expect(componente.previaAdmin()).toBe(false);
    expect(visor(harness)?.documento.id).toBe(46);
    expect(getDocumentoPreviaAdmin$).not.toHaveBeenCalled();
    await componente.volverABiblioteca();
    expect(TestBed.inject(Router).url).toContain('vista=documentos');
  });

  it('no consulta administración ni monta un lector para Alicante sin acceso', async () => {
    getDocumentTree$.mockReturnValueOnce(of([]));
    const harness = await RouterTestingHarness.create(
      ruta + '?tema=82&doc=46&vista=librillo',
    );
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    expect(componente.seleccion().documento).toBeUndefined();
    expect(componente.seleccion().temaInaccesible).toBe(true);
    expect(visor(harness)).toBeUndefined();
    expect(getDocumentoPreviaAdmin$).not.toHaveBeenCalled();
    expect(harness.routeNativeElement?.textContent).toContain(
      'no está disponible',
    );
  });

  const preparado = {
    ...doc,
    librillo: { edicion: 'R12', titulo: 'Estatutos' },
  };
  const conDocumento = (documento: DocumentoTemario) => [
    {
      id: 1,
      nombre: 'Normativa',
      temas: [{ ...tema, documentos: [documento] }],
    },
  ];
  const ENLACES = [
    '',
    '&vista=librillo',
    '&vista=pdf',
    '&vista=pdf-clasico',
    '&vista=documentos',
    '&formato=pdf',
  ];
  const lector = (componente: PreviaLibrillosComponent) =>
    componente.lectorR12Activo()
      ? 'hoja'
      : componente.lectorPdfMotorActivo()
        ? 'pdf'
        : componente.lectorPdfActivo()
          ? 'clasico'
          : 'ninguno';

  async function abrirDocumento(
    documento: DocumentoTemario,
    consulta = '',
    admin = false,
  ) {
    if (admin) {
      rol = Rol.ADMIN;
      getDocumentoPreviaAdmin$.mockReturnValueOnce(of(conDocumento(documento)));
    } else {
      getDocumentTree$.mockReturnValueOnce(of(conDocumento(documento)));
    }
    const harness = await RouterTestingHarness.create(
      ruta + '?tema=9&doc=21' + consulta,
    );
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    const marco = () =>
      harness.routeDebugElement!.query(By.css('app-estudio-workspace'))
        ?.componentInstance;
    return { harness, componente, marco };
  }

  describe.each([
    ['alumno', false],
    ['previa de administración', true],
  ])('vista única del documento (%s)', (_, admin) => {
    beforeEach(() => {
      r12Activo = true;
      pdfInteractivo = true;
    });

    it.each(ENLACES)(
      'el preparado con PDF abre su hoja con «%s»',
      async (q) => {
        const { harness, componente, marco } = await abrirDocumento(
          preparado,
          q,
          admin,
        );
        expect(lector(componente)).toBe('hoja');
        expect(marco().formatoIntegrado).toBe('r12');
        expect(marco().tituloIntegrado).toBe('Estatutos');
        expect(visor(harness)).toBeUndefined();
        expect(harness.routeNativeElement?.textContent).not.toContain(
          'PDF original',
        );
        expect(
          harness.routeNativeElement?.querySelector('[role="group"] button'),
        ).toBeNull();
      },
    );

    it.each(ENLACES)(
      'sin preparar abre el PDF en el motor con «%s»',
      async (q) => {
        const { componente, marco } = await abrirDocumento(doc, q, admin);
        expect(lector(componente)).toBe('pdf');
        expect(marco().formatoIntegrado).toBe('pdf');
        expect(marco().accionesExtra).not.toContain('r12');
      },
    );

    it.each([
      ['preparado', preparado],
      ['sin preparar', doc],
    ])('«referencia» sigue abriendo el visor clásico (%s)', async (__, d) => {
      const { harness, componente } = await abrirDocumento(
        d,
        '&vista=librillo&pagina=3&referencia=8',
        admin,
      );
      expect(lector(componente)).toBe('clasico');
      expect(visor(harness).documento).toBe(d);
    });
  });

  it.each([
    ['LIBRILLOS', false, true, preparado, 'clasico'],
    ['LIBRILLOS', false, true, doc, 'clasico'],
    ['LIBRILLO_PDF_INTERACTIVO', true, false, preparado, 'hoja'],
    ['LIBRILLO_PDF_INTERACTIVO', true, false, doc, 'clasico'],
  ])(
    'con %s apagado usa el visor que corresponde',
    async (_, librillos, pdf, documento, esperado) => {
      r12Activo = librillos;
      pdfInteractivo = pdf;
      const { componente } = await abrirDocumento(documento);
      expect(lector(componente)).toBe(esperado);
    },
  );

  it('si el motor no puede abrir un PDF pasa al visor clásico sin salir de la vista', async () => {
    r12Activo = true;
    pdfInteractivo = true;
    const { harness, componente, marco } = await abrirDocumento(doc);
    const url = TestBed.inject(Router).url;
    marco().pdfClasico.emit();
    harness.detectChanges();
    expect(lector(componente)).toBe('clasico');
    expect(visor(harness).documento).toBe(doc);
    expect(TestBed.inject(Router).url).toBe(url);
  });

  it('guarda al pasar del visor clásico de una referencia a la hoja', async () => {
    r12Activo = true;
    const { harness } = await abrirDocumento(preparado, '&referencia=8');
    const clasico = visor(harness);
    await harness.navigateByUrl(ruta + '?tema=9&doc=21');
    expect(clasico.guardarAntesDeSalir).toHaveBeenCalledTimes(1);
  });

  it('abre el árbol sin selección incluso con una vista antigua', async () => {
    const harness = await RouterTestingHarness.create(ruta + '?vista=librillo');
    const root = harness.routeNativeElement!;
    expect(root.querySelector('h1')?.textContent).toContain('Mis documentos');
    expect(
      root.querySelector('[aria-label="Buscar documentos"]'),
    ).not.toBeNull();
    expect(
      root
        .querySelector('[aria-label="Normativa"]')
        ?.getAttribute('aria-expanded'),
    ).toBe('false');
    expect(visor(harness)).toBeUndefined();
  });

  it('abre el PDF y muestra el título del documento al entrar por un tema', async () => {
    const harness = await RouterTestingHarness.create(ruta + '?tema=9');
    const root = harness.routeNativeElement!;
    expect(root.querySelector('h1')?.textContent?.trim()).toBe(
      doc.identificador,
    );
    expect(
      root.querySelector(
        'button[aria-label="Técnika Fire — Volver al campus"] img',
      ),
    ).not.toBeNull();
    expect(root.querySelector('p-dropdown, [role="tablist"]')).toBeNull();
    expect(visor(harness).documento).toBe(doc);
  });

  it('abre la rama del tema en el enlace antiguo de documentos y da prioridad a un documento explícito', async () => {
    const harness = await RouterTestingHarness.create(
      ruta + '?tema=9&vista=documentos',
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(visor(harness)).toBeUndefined();
    expect(
      harness.routeNativeElement?.querySelector('#temario-doc-21'),
    ).not.toBeNull();
    const lectura =
      ruta + '?tema=9&doc=21&pagina=3&referencia=8&vista=documentos';
    await harness.navigateByUrl(lectura);
    const lector = visor(harness);
    expect(lector.documento).toBe(doc);
    expect(TestBed.inject(Router).url).toBe(lectura);

    await harness.navigateByUrl(lectura.replace('pagina=3', 'pagina=4'));
    expect(lector.guardarAntesDeSalir).not.toHaveBeenCalled();
    expect(visor(harness)).toBe(lector);
  });

  it('bloquea el cambio de documento si falla el guardado y reintenta una vez por navegación', async () => {
    const inicio = ruta + '?tema=9&doc=21&pagina=3&referencia=8';
    const harness = await RouterTestingHarness.create(inicio);
    const lector = visor(harness);
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    const router = TestBed.inject(Router);
    lector.guardarAntesDeSalir.mockResolvedValueOnce(false);

    const destino = ruta + '?tema=9&doc=22&vista=librillo';
    expect(await router.navigateByUrl(destino)).toBe(false);
    harness.detectChanges();
    expect(router.url).toBe(inicio);
    expect(visor(harness)).toBe(lector);
    expect(componente.salidaPendiente()).toContain('doc=22');
    expect(lector.guardarAntesDeSalir).toHaveBeenCalledTimes(1);

    lector.estadoGuardadoAlSalir.mockReturnValue('local');
    componente.reintentarSalida();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(lector.guardarAntesDeSalir).toHaveBeenCalledTimes(2);
    expect(visor(harness).documento).toBe(otro);
    expect(router.parseUrl(router.url).queryParams).toEqual({
      tema: '9',
      doc: '22',
      vista: 'librillo',
    });
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('Sincronización pendiente'),
    );
  });

  it('recupera solamente el banco fallido y resuelve el PDF desde el árbol disponible', async () => {
    getAllTemas$.mockReturnValueOnce(throwError(() => new Error('Sin banco')));
    const harness = await RouterTestingHarness.create(ruta + '?doc=21');
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    const lector = visor(harness);
    expect(lector.documento).toBe(doc);
    expect(componente.fallos()).toEqual(['banco']);
    expect(componente.temasDePractica()).toEqual([]);

    componente.recargar('banco');
    harness.detectChanges();
    expect(componente.fallos()).toEqual([]);
    expect(componente.temasDePractica().map((tema) => tema.id)).toEqual([9]);
    expect(visor(harness)).toBe(lector);
    expect(getDocumentTree$).toHaveBeenCalledTimes(1);
  });

  it('no monta un PDF si el documento pertenece a otro tema', async () => {
    getAllTemas$.mockReturnValueOnce(
      of([tema, { id: 10, numero: 10, descripcion: 'Anexos' }]),
    );
    const harness = await RouterTestingHarness.create(ruta + '?tema=10&doc=21');
    expect(visor(harness)).toBeUndefined();
    expect(harness.routeNativeElement?.textContent).toContain(
      'Este documento no está disponible en el tema seleccionado.',
    );
  });

  it('vuelve a la biblioteca con la búsqueda y ramas tras un fallo de guardado del lector', async () => {
    const inicio = ruta + '?vista=documentos&tema=9';
    const harness = await RouterTestingHarness.create(inicio);
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    const router = TestBed.inject(Router);
    expect(
      harness.routeNativeElement?.querySelector('h1')?.textContent,
    ).toContain('Mis documentos');
    expect(
      harness.routeNativeElement?.querySelector('.selector-temas'),
    ).toBeNull();

    componente.buscarEnBiblioteca('NORMÁTIVA');
    harness.detectChanges();
    harness.routeNativeElement
      ?.querySelector<HTMLButtonElement>('#temario-doc-21')
      ?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(router.parseUrl(router.url).queryParams).toEqual({
      tema: '9',
      doc: '21',
      vista: 'librillo',
    });
    const lector = visor(harness);
    expect(lector.documento).toBe(doc);
    lector.guardarAntesDeSalir.mockResolvedValueOnce(false);
    expect(await componente.volverABiblioteca()).toBe(false);
    expect(componente.salidaPendiente()).toBe(inicio);

    componente.reintentarSalida();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(router.url).toBe(inicio);
    expect(lector.guardarAntesDeSalir).toHaveBeenCalledTimes(2);
    expect(componente.busquedaBiblioteca()).toBe('NORMÁTIVA');
    expect(
      harness.routeNativeElement?.querySelector('#temario-doc-21'),
    ).not.toBeNull();
    expect(visor(harness)).toBeUndefined();
  });

  it('abre la rama real al volver de un documento sin historial del árbol', async () => {
    const harness = await RouterTestingHarness.create(ruta + '?doc=22');
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    expect(await componente.volverABiblioteca()).toBe(true);
    harness.detectChanges();
    expect(
      harness.routeNativeElement?.querySelector('#temario-doc-22'),
    ).not.toBeNull();
    expect(visor(harness)).toBeUndefined();
  });

  it('recupera el documento de una entrada de historial anterior sin URL ni ramas', async () => {
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    await router.navigateByUrl(ruta + '?doc=22', {
      state: {
        misDocumentos: {
          tema: 9,
          busqueda: '',
          scroll: 0,
          foco: 'temario-doc-22',
          ramasAbiertas: [],
          ramasCerradasConFiltro: [],
        },
      },
    });
    harness.detectChanges();
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    expect(await componente.volverABiblioteca()).toBe(true);
    harness.detectChanges();
    expect(
      harness.routeNativeElement?.querySelector('#temario-doc-22'),
    ).not.toBeNull();
  });

  const metadata = (paginas: number) => ({
    versionMotor: 2,
    formato: 'r12',
    revisionContenido: 'rev',
    titulo: 'Estatutos',
    paginas,
    material: {
      items: [
        { tipo: 'test', anclas: [{ formato: 'r12', hoja: 1 }] },
        { tipo: 'test', anclas: [{ formato: 'r12', hoja: 7 }] },
        { tipo: 'cards', anclas: [{ formato: 'r12', hoja: 2 }] },
        { tipo: 'datos', anclas: [{ formato: 'r12', hoja: 3 }] },
      ],
    },
    capacidades: {
      practica: true,
      cuaderno: true,
      retos: true,
      editor: false,
    },
  });
  const hoja = (id: number, titulo: string) => ({
    ...doc,
    id,
    identificador: 'Antiguo ' + id,
    librillo: { edicion: 'R12', titulo },
  });
  const dosTemas = () => [
    {
      id: 1,
      nombre: 'Normativa',
      temas: [
        {
          id: 47,
          numero: 47,
          descripcion: 'Primero',
          documentos: [145, 146, 147, 148, 149]
            .map((id) => hoja(id, 'Hoja ' + id))
            .concat(otro as ReturnType<typeof hoja>),
        },
        {
          id: 75,
          numero: 75,
          descripcion: 'Segundo',
          documentos: [hoja(151, 'Atlas')],
        },
      ],
    },
  ];
  const cifras = (req: { url: string }) =>
    req.url.includes('/librillo/estudio');
  const documentoPedido = (req: { request: { url: string } }) =>
    Number(req.request.url.match(/documentos\/(\d+)\//)![1]);

  it('carga las cifras solo de los temas abiertos, pocas a la vez, sin repetir y aunque fallen', async () => {
    r12Activo = true;
    sesionSub = '1';
    getDocumentTree$.mockReturnValueOnce(of(dosTemas()));
    const harness = await RouterTestingHarness.create(
      ruta + '?vista=documentos',
    );
    const componente = harness.routeDebugElement!
      .componentInstance as PreviaLibrillosComponent;
    const http = TestBed.inject(HttpTestingController);
    harness.detectChanges();
    http.expectNone(cifras);

    componente.alternarRama('modulo-1');
    componente.alternarRama('tema-1-47');
    harness.detectChanges();
    const primeras = http.match(cifras);
    expect(primeras.map(documentoPedido)).toEqual([145, 146, 147]);
    primeras[0].flush(metadata(19));
    primeras[1].flush('fallo', { status: 500, statusText: 'Error' });
    primeras[2].flush(metadata(1));
    harness.detectChanges();
    const resto = http.match(cifras);
    expect(resto.map(documentoPedido)).toEqual([148, 149]);
    resto.forEach((req) => req.flush(metadata(2)));
    harness.detectChanges();
    const texto = harness.routeNativeElement!.textContent!;
    expect(texto).toContain('19 hojas · 2 preguntas · 1 tarjeta · 1 dato');
    expect(texto).not.toContain('Cargando contenido');
    expect(
      harness.routeNativeElement!.querySelector('#temario-doc-146'),
    ).not.toBeNull();

    componente.alternarRama('tema-1-47');
    harness.detectChanges();
    componente.alternarRama('tema-1-47');
    harness.detectChanges();
    http.expectNone(cifras);

    componente.buscarEnBiblioteca('antiguo 151');
    harness.detectChanges();
    expect(http.match(cifras).map(documentoPedido)).toEqual([151]);
    expect(harness.routeNativeElement!.textContent).toContain('Atlas');
  });

  it('el título del Librillo abre la misma vista desde la biblioteca', async () => {
    r12Activo = true;
    getDocumentTree$.mockReturnValueOnce(of(conDocumento(preparado)));
    const harness = await RouterTestingHarness.create(
      ruta + '?vista=documentos&tema=9',
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    root.querySelector<HTMLElement>('.librillo-principal')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(
      TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams,
    ).toEqual({ tema: '9', doc: '21', vista: 'librillo' });
    expect(root.querySelector('h1')?.textContent?.trim()).toBe('Estatutos');
  });

  describe('enlace antiguo de la edición interactiva', () => {
    const librillosMenu = environment.librillosMenu;
    afterEach(() => (environment.librillosMenu = librillosMenu));

    async function destino(consulta: Record<string, string>) {
      sesionSub = '1';
      TestBed.overrideProvider(Store, {
        useValue: {
          select: () =>
            of({
              id: 1,
              rol,
              suscripciones: [
                { tipo: SuscripcionTipo.BASIC, status: 'ACTIVE' },
              ],
            }),
        },
      });
      const resultado = TestBed.runInInjectionContext(() =>
        edicionEnLibrilloGuard(
          {
            paramMap: convertToParamMap({ documentoId: '21' }),
            queryParams: consulta,
          } as never,
          {} as never,
        ),
      );
      const valor =
        typeof resultado === 'boolean'
          ? resultado
          : await firstValueFrom(resultado as Observable<unknown>);
      return valor === true
        ? true
        : TestBed.inject(Router).serializeUrl(valor as never);
    }

    it('redirige a la vista única del documento', async () => {
      environment.librillosMenu = true;
      r12Activo = true;
      expect(await destino({ tema: '9', original: 'pdf', vista: 'pdf' })).toBe(
        '/app/librillos?tema=9&doc=21&vista=librillo',
      );
    });

    it.each([
      ['fuera de staging', false, true],
      ['con LIBRILLOS apagado', true, false],
    ])('no cambia %s', async (_, menu, librillos) => {
      environment.librillosMenu = menu;
      r12Activo = librillos;
      expect(await destino({ tema: '9' })).toBe(true);
    });
  });

  it('distingue la biblioteca sin publicaciones de un enlace ajeno al catálogo', async () => {
    getDocumentTree$.mockReturnValueOnce(of([]));
    const harness = await RouterTestingHarness.create(
      ruta + '?vista=documentos',
    );
    expect(harness.routeNativeElement?.textContent).toContain(
      'Todavía no hay documentos publicados',
    );
    await harness.navigateByUrl(ruta + '?vista=documentos&doc=9999');
    expect(harness.routeNativeElement?.textContent).toContain(
      'Este tema o documento no está disponible',
    );
    expect(harness.routeNativeElement?.textContent).not.toContain(
      'Todavía no hay documentos publicados',
    );
  });
});

describe('Temario sin Documentación', () => {
  it('devuelve al perfil, como el resto de módulos apagados', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AppConfigService,
          useValue: { isModuloHabilitado: () => false },
        },
        { provide: AuthService, useValue: { sessionSnapshot: () => ({}) } },
        { provide: UserService, useValue: {} },
      ],
    });
    const destino = TestBed.runInInjectionContext(() =>
      previaLibrillosGuard({} as never, {} as never),
    );
    expect(String(destino)).toBe('/app/profile');
  });
});
