import { DOCUMENT, Location, NgTemplateOutlet } from '@angular/common';
import fuentesR12 from '../fuentes-r12/fuentes.frame';
import { EstudioWorkspaceComponent } from '../estudio-workspace.component';
import { AccionDocumentoR12 } from '../estudio-frame-runtime';
import { Tema } from '../../shared/models/pregunta.model';
import { leerResumenesR12, ResumenR12 } from '../estudio-resumen-r12';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  TemplateRef,
  afterNextRender,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationBehaviorOptions,
  ParamMap,
  Router,
  RouterLink,
  UrlTree,
} from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ToastrService } from 'ngx-toastr';
import {
  Observable,
  Subject,
  catchError,
  distinctUntilChanged,
  combineLatest,
  filter,
  map,
  of,
  startWith,
  switchMap,
  timeout,
} from 'rxjs';
import { usuarioIdDeSubject } from '../../cursos/services/hidraulica-interactivo.service';
import { parametrosListaDocumentacion } from '../../documentacion/documentation-list-state';
import { DocumentosDelTemaComponent } from '../../documentacion/documentos-del-tema/documentos-del-tema.component';
import { OposicionIdentidadComponent } from '../../shared/alumno-cards/oposicion-identidad.component';
import { DocumentosService } from '../../documentacion/services/documentacion.service';
import { AppConfigService } from '../../services/app-config.service';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import {
  CATALOGO_OPOSICION_LABELS,
  Oposicion,
} from '../../shared/models/subscription.model';
import { esSuscripcionVigente } from '../../shared/utils/membresia-externa.util';
import { TemaService } from '../../services/tema.service';
import { ModuloApp } from '../../shared/models/modulo-app.enum';
import {
  ContextoPdfLibrillo,
  LibrilloContextoPdfService,
} from './librillo-contexto-pdf.service';
import { LibrilloPracticaComponent } from './librillo-practica.component';
import {
  PILOTOS_TABLET_ALICANTE,
  ConteoPiloto,
  conteoPilotoDesdeMetadata,
  esPilotoTablet as esDocumentoPilotoTablet,
} from './librillo-piloto';
import { EstudioApiService } from '../estudio-api.service';
import { PreviaLibrillosPdfComponent } from './previa-librillos-pdf.component';
import {
  RUTA_PREVIA_LIBRILLOS,
  ORIGEN_BIBLIOTECA,
  EstadoBiblioteca,
  RetornoBiblioteca,
  esVistaBiblioteca,
  parametrosPracticaLibrillo,
} from './previa-librillos';
import {
  agruparBibliotecaDocumentos,
  agruparBibliotecaPorOposicion,
  crearBibliotecaDocumentos,
  crearTemarioLibrillo,
  filtrarBibliotecaDocumentos,
  pdfDisponible,
  seleccionLibrillo,
  tituloDeBiblioteca,
} from './temario-librillo';

type FuenteTemario = 'banco' | 'arbol';
type Carga<T> = {
  estado: 'cargando' | 'error' | 'disponible';
  datos: T[];
};

const cargando = { estado: 'cargando', datos: [] as never[] } as const;

@Component({
  standalone: true,
  imports: [
    RouterLink,
    NgTemplateOutlet,
    ButtonModule,
    InputTextModule,
    DocumentosDelTemaComponent,
    PreviaLibrillosPdfComponent,
    LibrilloPracticaComponent,
    EstudioWorkspaceComponent,
    OposicionIdentidadComponent,
  ],
  providers: [LibrilloContextoPdfService],
  templateUrl: './previa-librillos.component.html',
  styleUrl: './previa-librillos.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreviaLibrillosComponent {
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly usuarios = inject(UserService);
  private readonly documentos = inject(DocumentosService);
  private readonly banco = inject(TemaService);
  private readonly config = inject(AppConfigService);
  private readonly estudio = inject(EstudioApiService);
  private readonly contextoPdf = inject(LibrilloContextoPdfService);
  private readonly conteosCargando = new Set<number>();
  private destruido = false;
  private readonly sesion = this.auth.sessionSnapshot();
  private readonly actualizar = new Subject<FuenteTemario>();
  private readonly toast = inject(ToastrService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private guardando: Promise<boolean> | null = null;
  readonly salidaPendiente = signal<string | null>(null);
  private opcionesSalidaPendiente?: NavigationBehaviorOptions;
  private readonly visorPdf = viewChild(PreviaLibrillosPdfComponent);
  protected readonly visorR12 = viewChild(EstudioWorkspaceComponent);
  protected logoMotorDisponible() {
    return (
      this.lectorMotorActivo() && !!this.visorR12()?.logoInternoDisponible()
    );
  }
  readonly panelPractica = viewChild(LibrilloPracticaComponent);
  private readonly botonRegreso =
    viewChild<ElementRef<HTMLButtonElement>>('botonRegreso');
  private readonly tabLectura =
    viewChild<ElementRef<HTMLButtonElement>>('tabLectura');
  private referenciaEnCurso:
    | (ContextoPdfLibrillo & { referencia: number })
    | null = null;
  readonly errorReferencia = signal(false);
  private readonly params = toSignal(this.ruta.queryParamMap, {
    initialValue: this.ruta.snapshot.queryParamMap,
  });
  readonly previaAdmin = toSignal(
    this.ruta.data.pipe(map((data) => data['previaAdmin'] === true)),
    { initialValue: this.ruta.snapshot.data['previaAdmin'] === true },
  );
  private readonly resultadosBiblioteca = viewChild<ElementRef<HTMLElement>>(
    'resultadosBiblioteca',
  );
  private readonly cabecera =
    viewChild<ElementRef<HTMLHeadingElement>>('tituloTemario');
  readonly busquedaBiblioteca = signal('');
  readonly origenBiblioteca = ORIGEN_BIBLIOTECA;
  private readonly ramasAbiertas = signal<readonly string[]>([]);
  private readonly ramasCerradasConBusqueda = signal<readonly string[]>([]);

  private readonly fuentes = toSignal(
    combineLatest([
      this.auth.currentIdentity$.pipe(startWith(null)),
      this.ruta.data,
    ]).pipe(
      map(([, data]) => ({
        vigente: this.auth.isSessionCurrent(this.sesion),
        previa: data['previaAdmin'] === true,
      })),
      distinctUntilChanged(
        (a, b) => a.vigente === b.vigente && a.previa === b.previa,
      ),
      switchMap(({ vigente, previa }) =>
        !vigente
          ? of(null)
          : previa
            ? combineLatest({
                banco: of<Carga<Tema>>({ estado: 'disponible', datos: [] }),
                arbol: this.ruta.queryParamMap.pipe(
                  map((params) => ({
                    doc: usuarioIdDeSubject(params.get('doc')),
                    tema: usuarioIdDeSubject(params.get('tema')),
                    temaExplicito: params.has('tema'),
                  })),
                  distinctUntilChanged(
                    (a, b) =>
                      a.doc === b.doc &&
                      a.tema === b.tema &&
                      a.temaExplicito === b.temaExplicito,
                  ),
                  switchMap(({ doc, tema, temaExplicito }) =>
                    this.cargarFuente('arbol', () =>
                      doc === null || (temaExplicito && tema === null)
                        ? of([])
                        : this.documentos.getDocumentoPreviaAdmin$(doc, tema),
                    ),
                  ),
                ),
              })
            : combineLatest({
                banco: this.cargarFuente('banco', () =>
                  this.banco.getAllTemas$(),
                ),
                arbol: this.cargarFuente('arbol', () =>
                  this.documentos.getDocumentTree$(),
                ),
              }),
      ),
    ),
    { initialValue: { banco: cargando, arbol: cargando } },
  );

  readonly estado = computed(() => {
    const fuentes = this.fuentes();
    if (!fuentes) return 'sesion';
    if (
      fuentes.banco.estado === 'disponible' ||
      fuentes.arbol.estado === 'disponible'
    )
      return 'disponible';
    if (
      fuentes.banco.estado === 'cargando' ||
      fuentes.arbol.estado === 'cargando'
    )
      return 'cargando';
    return 'error';
  });
  readonly fallos = computed(() => {
    const fuentes = this.fuentes();
    if (!fuentes) return [];
    return (['banco', 'arbol'] as const).filter(
      (fuente) => fuentes[fuente].estado === 'error',
    );
  });
  readonly arbolDisponible = computed(
    () => this.fuentes()?.arbol.estado === 'disponible',
  );
  readonly arbolCargando = computed(
    () => this.fuentes()?.arbol.estado === 'cargando',
  );
  readonly esBiblioteca = computed(() => esVistaBiblioteca(this.params()));
  private readonly arbolBiblioteca = computed(
    () => this.fuentes()?.arbol.datos,
  );
  readonly biblioteca = computed(() =>
    crearBibliotecaDocumentos(this.arbolBiblioteca() ?? []),
  );
  readonly gruposBiblioteca = computed(() =>
    agruparBibliotecaDocumentos(
      this.arbolBiblioteca() ?? [],
      filtrarBibliotecaDocumentos(this.biblioteca(), this.busquedaBiblioteca()),
    ),
  );
  private readonly perfil = toSignal(
    combineLatest([this.auth.currentIdentity$, this.ruta.data]).pipe(
      switchMap(([, data]) =>
        data['previaAdmin'] !== true && this.auth.isSessionCurrent(this.sesion)
          ? this.usuarios.getUserProfile$().pipe(catchError(() => of(null)))
          : of(null),
      ),
    ),
    { initialValue: null },
  );
  readonly gruposOposicion = computed(() => {
    const oposiciones = (this.perfil()?.suscripciones ?? [])
      .filter((s) => esSuscripcionVigente(s))
      .map((s) => s.oposicion)
      .filter((op) => Object.values(Oposicion).includes(op));
    return agruparBibliotecaPorOposicion(
      this.gruposBiblioteca(),
      oposiciones,
    ).map((g) => ({
      ...g,
      nombre: CATALOGO_OPOSICION_LABELS[g.id as Oposicion] ?? g.id,
      temas: new Set(g.modulos.flatMap((m) => m.temas.map((t) => t.id))).size,
      documentos: new Set(
        g.modulos.flatMap((m) =>
          m.temas.flatMap((t) => t.documentos.map((d) => d.id)),
        ),
      ).size,
    }));
  });
  readonly oposicionSeleccionada = signal('');
  readonly gruposVisibles = computed(() => {
    const grupos = this.gruposOposicion();
    if (this.busquedaBiblioteca().trim()) {
      const modulos = this.gruposBiblioteca();
      return modulos.length ? [{ id: '', nombre: '', modulos }] : [];
    }
    return grupos.filter((g) => !g.id || g.id === this.oposicionSeleccionada());
  });
  elegirOposicion(id: string) {
    this.oposicionSeleccionada.set(id);
    this.ramasAbiertas.set([]);
    this.resultadosBiblioteca()?.nativeElement.scrollTo(0, 0);
  }
  private readonly busquedaActiva = computed(
    () => !!this.busquedaBiblioteca().trim(),
  );
  readonly temas = computed(() => {
    const fuentes = this.fuentes();
    return fuentes
      ? crearTemarioLibrillo(fuentes.banco.datos, fuentes.arbol.datos)
      : [];
  });
  readonly temasDePractica = computed(() =>
    this.temas().filter((tema) => tema.enBanco),
  );
  readonly seleccion = computed(() =>
    seleccionLibrillo(this.temas(), this.params()),
  );
  readonly tituloLectura = computed(() => {
    const { tema, documento } = this.seleccion();
    return documento
      ? tituloDeBiblioteca(documento, tema?.descripcion)
      : (tema?.titulo ?? 'Temario');
  });
  private readonly claveSeleccion = computed(() => {
    const { tema, documento } = this.seleccion();
    return tema ? `${tema.id}:${documento?.id ?? ''}` : null;
  });
  readonly recursosMontados = computed(() => {
    const clave = this.claveSeleccion();
    return clave
      ? [
          this.lectorMotorActivo()
            ? clave +
              (this.lectorPdfMotorActivo() ? ':pdf:' : ':r12:') +
              (this.params().get('pagina') ?? '')
            : clave,
        ]
      : [];
  });
  readonly parametrosPractica = computed(() => {
    const { tema, documento } = this.seleccion();
    return !this.previaAdmin() &&
      !this.lectorMotorActivo() &&
      !this.seleccion().documentoInaccesible &&
      tema?.enBanco
      ? parametrosPracticaLibrillo({
          id: tema.id,
          documentoId: documento?.isDownloadable ? documento.id : undefined,
        })
      : undefined;
  });
  readonly testActivo = computed(() =>
    this.config.isModuloHabilitado(ModuloApp.TEST),
  );
  readonly flashcardsActivas = computed(() =>
    this.config.isModuloHabilitado(ModuloApp.FLASHCARDS),
  );
  readonly pdfInteractivo = computed(() =>
    this.config.isModuloHabilitado(ModuloApp.LIBRILLO_PDF_INTERACTIVO),
  );
  readonly librillosActivos = computed(() =>
    this.config.isModuloHabilitado(ModuloApp.LIBRILLOS),
  );
  readonly practicaDisponible = computed(
    () =>
      !this.previaAdmin() &&
      !this.lectorMotorActivo() &&
      !this.seleccion().documentoInaccesible &&
      !!this.seleccion().tema?.enBanco &&
      this.pdfInteractivo() &&
      (this.testActivo() || this.flashcardsActivas()),
  );
  readonly esPilotoTablet = computed(() => {
    if (this.previaAdmin()) return false;
    const { tema, documento } = this.seleccion();
    return (
      !!documento &&
      documento.librillo?.edicion === 'R12' &&
      esDocumentoPilotoTablet(documento.id, tema?.id)
    );
  });
  private readonly vistaPiloto = computed<'r12' | 'pdf' | 'clasico'>(() => {
    const params = this.params();
    if (params.get('vista') === 'pdf-clasico') return 'clasico';
    if (params.get('vista') === 'pdf' || params.get('formato') === 'pdf')
      return 'pdf';
    return 'r12';
  });
  readonly conteosPiloto = signal<Readonly<Record<number, ConteoPiloto>>>({});
  readonly selectorVistaPilotoVisible = computed(
    () =>
      !this.esBiblioteca() &&
      this.esPilotoTablet() &&
      this.pdfOriginalDisponible() &&
      (this.lectorMotorActivo() || this.lectorPdfActivo()),
  );
  readonly lectorR12Activo = computed(
    () =>
      this.librillosActivos() &&
      this.seleccion().documento?.librillo?.edicion === 'R12' &&
      (this.esPilotoTablet()
        ? !this.pdfOriginalDisponible() || this.vistaPiloto() === 'r12'
        : !this.pdfOriginalDisponible()),
  );
  readonly pdfOriginalDisponible = computed(() => {
    const { documento } = this.seleccion();
    return !!documento && pdfDisponible(documento);
  });
  readonly lectorPdfMotorActivo = computed(
    () =>
      !this.lectorR12Activo() &&
      this.librillosActivos() &&
      this.pdfInteractivo() &&
      this.pdfOriginalDisponible() &&
      !this.params().has('referencia') &&
      this.params().get('vista') !== 'pdf-clasico' &&
      (!this.esPilotoTablet() || this.vistaPiloto() === 'pdf'),
  );
  readonly lectorMotorActivo = computed(
    () => this.lectorR12Activo() || this.lectorPdfMotorActivo(),
  );
  readonly bancoTema = computed(() => {
    const { tema, documento } = this.seleccion();
    return !this.previaAdmin() && this.lectorMotorActivo() && tema?.enBanco
      ? parametrosPracticaLibrillo({
          id: tema.id,
          documentoId: documento?.isDownloadable ? documento.id : undefined,
        })
      : undefined;
  });
  readonly accionesMotor = computed<AccionDocumentoR12[]>(() => {
    const acciones: AccionDocumentoR12[] = [];

    if (
      this.esPilotoTablet() &&
      this.pdfOriginalDisponible() &&
      this.lectorPdfMotorActivo()
    )
      acciones.push('r12');
    if (this.bancoTema()) {
      if (this.testActivo()) acciones.push('banco-test');
      if (this.flashcardsActivas()) acciones.push('banco-tarjetas');
    }
    return acciones;
  });
  readonly lectorPdfActivo = computed(
    () => !this.lectorMotorActivo() && this.pdfOriginalDisponible(),
  );
  readonly contextoPractica = computed(() => {
    const pdf = this.contextoPdf.contexto();
    return this.lectorPdfActivo() && pdf?.doc === this.seleccion().documento?.id
      ? pdf
      : null;
  });
  readonly pestana = this.contextoPdf.pestana;
  readonly panelIzquierdo = signal(true);
  readonly panelDerecho = signal(true);
  readonly plantillaNavegacion = signal<TemplateRef<unknown> | undefined>(
    undefined,
  );
  readonly plantillaTarjetas = signal<TemplateRef<unknown> | undefined>(
    undefined,
  );
  readonly parametrosRetornoAdmin = computed(() => ({
    temaId: this.seleccion().tema?.id ?? this.params().get('tema'),
    ...parametrosListaDocumentacion(this.params()),
  }));
  readonly puedeEditarReferencias = computed(
    () =>
      this.previaAdmin() &&
      !!this.seleccion().documento &&
      (this.lectorR12Activo() ||
        (this.pdfOriginalDisponible() &&
          this.librillosActivos() &&
          this.pdfInteractivo())),
  );

  readonly resumenesR12 = signal<Record<number, ResumenR12>>({});

  constructor() {
    // Los PDF convencionales comparten las fuentes locales del lector R12.
    // Solo están registradas en el documento mientras se utiliza este visor.
    effect((onCleanup) => {
      if (this.esBiblioteca() || !this.lectorPdfActivo()) return;
      const estilo = this.document.createElement('style');
      estilo.textContent = fuentesR12;
      this.document.head.append(estilo);
      onCleanup(() => estilo.remove());
    });
    effect(
      (onCleanup) => {
        const biblioteca = this.biblioteca();
        const vigente =
          this.estado() !== 'sesion' && this.auth.isSessionCurrent(this.sesion);
        const usuario = usuarioIdDeSubject(this.sesion.sub);
        this.resumenesR12.set({});
        if (
          !this.esBiblioteca() ||
          this.previaAdmin() ||
          !vigente ||
          usuario === null ||
          !biblioteca.size
        )
          return;
        const ids = [...biblioteca.values()]
          .filter(({ documento }) => documento.librillo?.edicion === 'R12')
          .map(({ documento }) => documento.id);
        let cancelado = false;
        onCleanup(() => {
          cancelado = true;
        });
        void leerResumenesR12(usuario, this.sesion.isImpersonating, ids).then(
          (resumenes) => {
            if (!cancelado && this.auth.isSessionCurrent(this.sesion))
              this.resumenesR12.set(resumenes);
          },
        );
      },
      { allowSignalWrites: true },
    );
    effect(
      () => {
        const biblioteca = this.biblioteca();
        const vigente =
          this.estado() !== 'sesion' && this.auth.isSessionCurrent(this.sesion);
        const usuario = usuarioIdDeSubject(this.sesion.sub);
        if (
          !this.esBiblioteca() ||
          this.previaAdmin() ||
          !vigente ||
          usuario === null ||
          !biblioteca.size
        )
          return;
        for (const [documentoId, temaId] of PILOTOS_TABLET_ALICANTE) {
          const recurso = biblioteca.get(documentoId);
          if (
            !recurso ||
            recurso.tema.id !== temaId ||
            recurso.documento.librillo?.edicion !== 'R12' ||
            this.conteosPiloto()[documentoId] ||
            this.conteosCargando.has(documentoId)
          )
            continue;
          this.conteosCargando.add(documentoId);
          this.estudio
            .metadata({ tipo: 'librillo', documentoId }, { formato: 'r12' })
            .pipe(timeout(15000))
            .subscribe({
              next: (metadata) => {
                const conteo = conteoPilotoDesdeMetadata(metadata);
                if (this.destruido || !conteo) return;
                this.conteosPiloto.update((actuales) => ({
                  ...actuales,
                  [documentoId]: conteo,
                }));
              },
              error: () => this.conteosCargando.delete(documentoId),
              complete: () => this.conteosCargando.delete(documentoId),
            });
        }
      },
      { allowSignalWrites: true },
    );
    effect(
      () => {
        // Las referencias y páginas del mismo documento conservan su panel de práctica.
        this.claveSeleccion();
        this.lectorPdfActivo();
        this.referenciaEnCurso = null;
        this.errorReferencia.set(false);
        this.pestana.set('lectura');
        this.panelIzquierdo.set(true);
        this.panelDerecho.set(true);
        this.plantillaTarjetas.set(undefined);
        this.plantillaNavegacion.set(undefined);
      },
      { allowSignalWrites: true },
    );
    effect(
      () => {
        const params = this.params();
        this.perfil();
        if (
          !this.previaAdmin() &&
          esVistaBiblioteca(params) &&
          this.arbolDisponible()
        ) {
          this.restaurarBiblioteca(params);
        }
      },
      { allowSignalWrites: true },
    );
    this.destroyRef.onDestroy(() => {
      this.destruido = true;
      this.actualizar.complete();
    });
  }

  private cargarFuente<T>(
    fuente: FuenteTemario,
    cargar: () => Observable<T[]>,
  ): Observable<Carga<T>> {
    return this.actualizar.pipe(
      filter((actualizar) => actualizar === fuente),
      startWith(fuente),
      switchMap(() =>
        cargar().pipe(
          timeout(15000),
          map((datos): Carga<T> => ({ estado: 'disponible', datos })),
          catchError(() => of<Carga<T>>({ estado: 'error', datos: [] })),
          startWith(cargando),
        ),
      ),
    );
  }

  abrirPdf(id: number) {
    const recurso = this.biblioteca().get(id);
    if (!this.esBiblioteca() || !recurso || !pdfDisponible(recurso.documento))
      return;
    const estado = this.conservarBiblioteca(id);
    void this.router
      .navigate([], {
        relativeTo: this.ruta,
        queryParamsHandling: 'merge',
        queryParams: {
          tema: recurso.tema.id,
          doc: id,
          vista: 'librillo',
          pagina: null,
          referencia: null,
        },
        preserveFragment: true,
        state: { misDocumentos: estado },
      })
      .then((cambio) => {
        if (cambio && !this.esBiblioteca()) {
          this.cabecera()?.nativeElement.focus({ preventScroll: true });
        }
      });
  }

  abrirPdfOriginal(id: number) {
    const recurso = this.biblioteca().get(id);
    if (!this.esBiblioteca() || !recurso || !pdfDisponible(recurso.documento))
      return;
    const estado = this.conservarBiblioteca(id);
    void this.router
      .navigate([], {
        relativeTo: this.ruta,
        queryParamsHandling: 'merge',
        queryParams: {
          tema: recurso.tema.id,
          doc: id,
          vista: 'pdf',
          formato: null,
          pagina: null,
          referencia: null,
        },
        preserveFragment: true,
        state: { misDocumentos: estado },
      })
      .then((cambio) => {
        if (cambio && !this.esBiblioteca()) {
          this.cabecera()?.nativeElement.focus({ preventScroll: true });
        }
      });
  }

  cambiarVistaPiloto(vista: 'r12' | 'pdf') {
    if (!this.esPilotoTablet() || !this.pdfOriginalDisponible())
      return Promise.resolve(false);
    if (
      (vista === 'pdf' && this.lectorPdfMotorActivo()) ||
      (vista === 'r12' && this.lectorR12Activo())
    )
      return Promise.resolve(true);
    return this.router.navigate([], {
      relativeTo: this.ruta,
      queryParamsHandling: 'merge',
      queryParams: {
        vista: vista === 'pdf' ? 'pdf' : 'librillo',
        formato: null,
        referencia: null,
      },
      preserveFragment: true,
      state: this.estadoRetornoBiblioteca(),
    });
  }

  abrirEdicion({ id, url }: { id: number; url: UrlTree }) {
    if (!this.esBiblioteca()) return;
    const estado = this.conservarBiblioteca(id);
    const recurso = this.biblioteca().get(id);
    if (
      this.librillosActivos() &&
      (recurso?.documento.librillo?.edicion === 'R12' ||
        !!(
          this.pdfInteractivo() &&
          recurso &&
          pdfDisponible(recurso.documento)
        ))
    ) {
      void this.router.navigate([], {
        relativeTo: this.ruta,
        queryParams: { tema: recurso.tema.id, doc: id, vista: 'librillo' },
        state: { misDocumentos: estado },
      });
      return;
    }
    void this.router.navigateByUrl(url, {
      state: { misDocumentos: estado, volverAMisDocumentos: true },
    });
  }

  readonly estadoRetornoBiblioteca = computed((): RetornoBiblioteca => {
    this.params();
    return { misDocumentos: this.estadoBibliotecaEnHistorial()?.misDocumentos };
  });

  buscarEnBiblioteca(busqueda: string) {
    this.busquedaBiblioteca.set(busqueda);
    this.ramasCerradasConBusqueda.set([]);
    const lista = this.resultadosBiblioteca()?.nativeElement;
    if (lista) lista.scrollTop = 0;
  }

  ramaAbierta(clave: string) {
    return this.busquedaActiva()
      ? !this.ramasCerradasConBusqueda().includes(clave)
      : this.ramasAbiertas().includes(clave);
  }

  alternarRama(clave: string) {
    const ramas = this.busquedaActiva()
      ? this.ramasCerradasConBusqueda
      : this.ramasAbiertas;
    ramas.update((actuales) =>
      actuales.includes(clave)
        ? actuales.filter((actual) => actual !== clave)
        : [...actuales, clave],
    );
  }

  private estadoBibliotecaEnHistorial() {
    return this.location.getState() as RetornoBiblioteca | null;
  }

  private conservarBiblioteca(id: number): EstadoBiblioteca {
    const estado: EstadoBiblioteca = {
      url: this.router.url,
      busqueda: this.busquedaBiblioteca(),
      scroll: this.resultadosBiblioteca()?.nativeElement.scrollTop ?? 0,
      foco: 'temario-doc-' + id,
      ramasAbiertas: this.ramasAbiertas(),
      oposicion: this.oposicionSeleccionada(),
      ramasCerradasConBusqueda: this.ramasCerradasConBusqueda(),
    };
    this.location.replaceState(this.location.path(true), '', {
      ...(this.location.getState() as Record<string, unknown>),
      misDocumentos: estado,
    });
    return estado;
  }

  private restaurarBiblioteca(params: ParamMap) {
    const historial = this.estadoBibliotecaEnHistorial();
    const estado = historial?.misDocumentos;
    const id =
      historial?.enfocarDocumentoBiblioteca ??
      usuarioIdDeSubject(estado?.foco?.match(/^temario-doc-(\d+)$/)?.[1]);
    const temaId = usuarioIdDeSubject(params.get('tema'));
    const ramas = new Set(estado?.ramasAbiertas);
    this.oposicionSeleccionada.set(estado?.oposicion ?? '');
    let foco: string | undefined;

    if (!estado?.url) {
      for (const modulo of this.arbolBiblioteca() ?? []) {
        for (const tema of modulo.temas) {
          const documento = tema.documentos.find((doc) => doc.id === id);
          if (!documento && (tema.id !== temaId || !tema.documentos.length)) {
            continue;
          }
          const claveTema = `tema-${modulo.id}-${tema.id}`;
          ramas.add('modulo-' + modulo.id);
          ramas.add(claveTema);
          const grupo = untracked(() => this.gruposOposicion()).find((g) =>
            g.modulos.some((m) => m.id === modulo.id),
          );
          if (grupo?.id) this.oposicionSeleccionada.set(grupo.id);
          foco = documento
            ? 'temario-doc-' + documento.id
            : 'rama-' + claveTema;
        }
      }
    }

    this.busquedaBiblioteca.set(estado?.busqueda ?? '');
    this.ramasAbiertas.set([...ramas]);
    this.ramasCerradasConBusqueda.set(
      estado?.ramasCerradasConBusqueda ?? estado?.ramasCerradasConFiltro ?? [],
    );

    afterNextRender(
      () => {
        if (this.params() !== params) return;
        const lista = this.resultadosBiblioteca()?.nativeElement;
        if (lista) lista.scrollTop = estado?.scroll ?? 0;
        const focoId = estado?.foco ?? foco;
        const destino =
          (focoId && document.getElementById(focoId)) ||
          this.cabecera()?.nativeElement;
        destino?.focus({ preventScroll: true });
        if (!estado?.url && focoId) {
          destino?.scrollIntoView?.({ block: 'nearest' });
        }
      },
      { injector: this.injector },
    );
  }

  abrirPdfClasico() {
    if (!this.lectorPdfMotorActivo()) return;
    return this.router.navigate([], {
      relativeTo: this.ruta,
      queryParamsHandling: 'merge',
      queryParams: { vista: 'pdf-clasico' },
      state: this.estadoRetornoBiblioteca(),
    });
  }

  navegarAccionMotor(accion: AccionDocumentoR12) {
    if (!this.accionesMotor().includes(accion)) return;
    if (accion === 'r12' || accion === 'pdf')
      return this.navegarDesdeR12(accion);
    const { tema, documento } = this.seleccion();
    if (!tema || !documento) return;
    if (accion === 'edicion')
      return this.router.navigate(
        ['/app/documentacion/alumno/librillo', documento.id],
        {
          queryParams: {
            tema: tema.id,
            desde: this.origenBiblioteca,
            vista: 'librillo',
            original: 'pdf',
          },
          state: this.estadoRetornoBiblioteca(),
        },
      );
    if (accion === 'editor')
      return this.router.navigate(
        ['/app/documentacion/librillo/editor', documento.id],
        {
          queryParams: this.parametrosRetornoAdmin(),
        },
      );
    const banco = this.bancoTema();
    if (!banco) return;
    return this.router.navigate(
      [
        accion === 'banco-test'
          ? '/app/test/alumno/realizar-test'
          : '/app/test/alumno/realizar-flash-cards-test',
      ],
      { queryParams: banco },
    );
  }

  navegarDesdeR12(accion: 'volver' | 'pdf' | 'r12') {
    if (accion === 'volver') return this.salirAlCampus();
    if (!this.esPilotoTablet() || !this.pdfOriginalDisponible())
      return undefined;
    return this.cambiarVistaPiloto(accion === 'pdf' ? 'pdf' : 'r12');
  }

  async salirAlCampus() {
    await this.visorR12()?.guardarAntesDeSalir();
    return this.volverABiblioteca();
  }

  volverABiblioteca() {
    if (this.previaAdmin()) {
      return this.router.navigate(['/app/documentacion'], {
        queryParams: this.parametrosRetornoAdmin(),
      });
    }
    const estado = this.estadoRetornoBiblioteca();
    if (estado.misDocumentos) {
      return this.router.navigateByUrl(
        estado.misDocumentos.url ?? RUTA_PREVIA_LIBRILLOS + '?vista=documentos',
        { state: estado },
      );
    }

    const { tema, documento } = this.seleccion();
    return this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { vista: 'documentos', tema: tema?.id },
      state: { enfocarDocumentoBiblioteca: documento?.id },
    });
  }

  async verEnTexto(referencia: ContextoPdfLibrillo & { referencia: number }) {
    const { tema, documento } = this.seleccion();
    const panel = this.panelPractica();
    if (!tema || documento?.id !== referencia.doc || !this.lectorPdfActivo())
      return;
    this.referenciaEnCurso = referencia;
    this.errorReferencia.set(false);
    this.pestana.set('lectura');
    const params = this.params();
    if (
      params.get('pagina') === String(referencia.pagina) &&
      params.get('referencia') === String(referencia.referencia)
    )
      return;

    const abierta = await this.router
      .navigate([], {
        relativeTo: this.ruta,
        queryParamsHandling: 'merge',
        queryParams: {
          tema: tema.id,
          doc: referencia.doc,
          vista:
            params.get('vista') === 'pdf-clasico'
              ? 'pdf-clasico'
              : params.get('vista') === 'pdf'
                ? 'pdf'
                : 'librillo',
          pagina: referencia.pagina,
          referencia: referencia.referencia,
        },
        preserveFragment: true,
        replaceUrl: true,
        state: this.estadoRetornoBiblioteca(),
      })
      .catch(() => false);
    if (
      referencia === this.referenciaEnCurso &&
      panel === this.panelPractica() &&
      panel?.regreso()
    ) {
      this.errorReferencia.set(!abierta);
    }
  }

  volverAPractica() {
    this.referenciaEnCurso = null;
    this.errorReferencia.set(false);
    this.panelPractica()?.volverAlIntento();
  }

  enfocarLectura() {
    (this.botonRegreso() ?? this.tabLectura())?.nativeElement.focus({
      preventScroll: true,
    });
  }

  recargar(fuente: FuenteTemario) {
    this.actualizar.next(fuente);
  }

  reintentarSalida() {
    const destino = this.salidaPendiente();
    if (destino) {
      void this.router.navigateByUrl(destino, this.opcionesSalidaPendiente);
    }
  }

  async guardarAntesDeSalir(destino?: string) {
    if (this.previaAdmin()) return true;
    const r12 = this.visorR12();
    if (r12) {
      await r12.guardarAntesDeSalir();
      return true;
    }
    const visor = this.visorPdf();
    if (!visor) return true;

    const opciones = this.router.getCurrentNavigation()?.extras;
    if (destino) {
      const url = this.router.parseUrl(destino);
      const ruta = url.root.children['primary']?.segments
        .map(({ path }) => path)
        .join('/');
      if (
        `/${ruta}` === RUTA_PREVIA_LIBRILLOS &&
        !esVistaBiblioteca(url.queryParamMap)
      ) {
        const actual = this.seleccion();
        const siguiente = seleccionLibrillo(this.temas(), url.queryParamMap);
        if (
          actual.tema?.id === siguiente.tema?.id &&
          actual.documento?.id === siguiente.documento?.id &&
          url.queryParamMap.get('vista') === this.params().get('vista')
        ) {
          return true;
        }
      }
    }

    this.guardando ??= visor
      .guardarAntesDeSalir()
      .catch(() => false)
      .finally(() => {
        this.guardando = null;
      });
    const guardado = await this.guardando;
    this.opcionesSalidaPendiente = guardado ? undefined : opciones;
    this.salidaPendiente.set(guardado ? null : (destino ?? null));
    const estado = visor.estadoGuardadoAlSalir();
    if (guardado && estado === 'local') {
      this.toast.warning(
        'Cambios guardados en este dispositivo. Sincronización pendiente.',
      );
    }
    return guardado;
  }
}
