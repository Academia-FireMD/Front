import {
  adaptarSeleccionEditorial,
  SeleccionEditorial,
} from '../documentacion/librillo-r12-seleccion';
import { DatePipe, Location } from '@angular/common';
import { AppearanceToggleComponent } from '../shared/components/appearance-toggle/appearance-toggle.component';
import { ButtonModule } from 'primeng/button';
import {
  aparienciaEstudio,
  imagenesPerfilEstudio,
  logoR12Estudio,
} from './estudio-tema';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  SimpleChanges,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Subject,
  combineLatest,
  firstValueFrom,
  takeUntil,
  timeout,
} from 'rxjs';
import { environment } from '../../environments/environment';
import { usuarioIdDeSubject } from '../cursos/services/hidraulica-interactivo.service';
import { AulaInmersivaService } from '../cursos/ui/aula-inmersiva.service';
import { AuthSessionSnapshot } from '../services/auth-session.service';
import { AppConfigService } from '../services/app-config.service';
import { AppearanceService } from '../services/appearance.service';
import { ModuloApp } from '../shared/models/modulo-app.enum';
import { isAppearancePreference } from '../shared/models/appearance.model';
import { AuthService } from '../services/auth.service';
import {
  ambitoBorrador,
  activarR12DesdeR07,
  BorradorReiniciado,
  escribirBorrador,
  leerBorradores,
  reiniciarBorradoresLibrillo,
  cambiarRevisionR12,
  leerRecuperacionesR12,
  RecuperacionR12,
  ambitoGlobalR12,
  tipoGlobalR12,
  leerGlobalesR12,
  escribirGlobalR12,
} from './estudio-borradores';
import {
  escribirResumenR12,
  validarResumenR12,
  invalidarResumenR12,
} from './estudio-resumen-r12';
import {
  CapacidadesEstudioR12,
  mensajeDeInstancia,
} from './estudio-capacidades';
import { DocumentosService } from '../documentacion/services/documentacion.service';
import type {
  EdicionPdf,
  RectanguloPdf,
} from './previa/librillo-pdf-api.service';
import type { FragmentoPdf } from './previa/previa-librillos-pdf.component';
import {
  ProveedorPdfLibrillo,
  solicitudPaginaPdf,
} from './previa/librillo-pdf-proveedor';
import {
  RecursoEstudio,
  EstudioApiService,
  ContextoEstudioV2,
  MetadataEstudioV2,
} from './estudio-api.service';
import { prepararDocumentoEstudio } from './estudio-documento';
import {
  BorradorPdfLocal,
  CuadernoPdfAnterior,
  CuadernoPdfAnteriorDetalle,
  esRevisionPdf,
  leerBorradoresPdfClasicos,
  notasCuadernoPdf,
} from './estudio-recuperacion-pdf';
import {
  CanalEstudio,
  AccionDocumentoR12,
  EstadoEstudio,
  RespuestaPuente,
} from './estudio-frame-runtime';
import {
  REFERENCIA_PSICO,
  operacionEstudio,
  registro,
} from './estudio-operaciones';
import {
  RUTA_PREVIA_LIBRILLOS,
  RetornoBiblioteca,
  retornoDeEdicionInteractiva,
} from './previa/previa-librillos';

interface InstanciaEstudio {
  session: AuthSessionSnapshot;
  userId: number;
  instance: string;
  recurso: RecursoEstudio;
  scope: string;
  cancel: Subject<void>;
  edition?: string;
  contenido?: string;
  v2?: ContextoEstudioV2;
  metadata?: MetadataEstudioV2;
  pdf?: ProveedorPdfLibrillo;
  objectUrl?: string;
  lastRequest: number;
  flush?: () => void;
  salida?: Promise<void>;
  capacidades?: CapacidadesEstudioR12;
  escrituras: Set<Promise<void>>;
  preview: boolean;
}

const ESTADOS: readonly EstadoEstudio[] = [
  'error',
  'offline',
  'limited',
  'saving',
  'pending',
  'loading',
  'saved',
  'ready',
];
const TEXTO: Record<EstadoEstudio, string> = {
  loading: 'Conectando con tu perfil…',
  ready: 'Perfil conectado',
  saving: 'Guardando en tu perfil…',
  pending: 'Cambios pendientes de guardar',
  saved: 'Guardado en tu perfil',
  offline:
    'Sin conexión con tu perfil. Cambios pendientes en este dispositivo.',
  error: 'No se pudo sincronizar con tu perfil',
  limited: 'Algunos cambios solo se han guardado en este dispositivo',
};

@Component({
  selector: 'app-estudio-workspace',
  standalone: true,
  imports: [ButtonModule, AppearanceToggleComponent, DatePipe],
  templateUrl: './estudio-workspace.component.html',
  styleUrl: './estudio-workspace.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'estudio-workspace',
    '[class.visor-inmersivo]': 'visorInmersivo',
    '[class.visor-r12]': 'activeR12() && !enPrevia',
    '[class.visor-en-previa]': 'enPrevia',
    '[class.visor-psico]': 'tipo === "psico"',
    '[attr.data-estado]': 'estado()',
    '(window:message)': 'recibir($event)',
    '(window:campus-appearance-change)': 'actualizarApariencia()',
  },
})
export class EstudioWorkspaceComponent {
  private readonly api = inject(EstudioApiService);
  private readonly documentos = inject(DocumentosService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly aula = inject(AulaInmersivaService);
  private readonly apariencia = inject(AppearanceService);
  private readonly configCampus = inject(AppConfigService);
  private readonly seguirPreferencia = effect(() => {
    this.apariencia.preference();
    this.actualizarApariencia();
  });
  private readonly frame = viewChild<ElementRef<HTMLIFrameElement>>('frame');
  private readonly volverButton =
    viewChild<ElementRef<HTMLButtonElement>>('volverButton');
  private active?: InstanciaEstudio;
  private secuenciaCarga = 0;

  activeR12() {
    return this.active?.edition === 'R12';
  }

  logoInternoDisponible() {
    return !!this.url() && this.activeR12();
  }

  readonly documentoPrevia = input<number>();
  readonly accionesExtra = input<readonly AccionDocumentoR12[]>([]);
  readonly accionDocumentoR12 = output<AccionDocumentoR12>();
  readonly formatoIntegrado = input<'r12' | 'pdf'>('r12');
  readonly pdfClasico = output<void>();
  readonly vistaEditorial = input<'borrador' | 'publicada'>();
  readonly paginasEditorial = input<number>();
  readonly edicionPdfCargada = output<EdicionPdf>();
  readonly seleccionPdf = output<FragmentoPdf>();
  readonly seleccionTextual = output<SeleccionEditorial>();
  readonly seleccionTextualVacia = output<void>();
  private hojaEditorial = 0;
  readonly editarItemPdf = output<{
    tipo: 'test' | 'cards' | 'datos' | 'marca';
    id: string;
  }>();
  readonly alternativaPdf = signal(false);
  readonly avisoLegacy = signal(false);
  readonly documentoIntegrado = input<number>();
  readonly previaAdmin = input(false);
  readonly pdfOriginalDisponible = input(false);
  readonly navegacionR12 = output<'volver' | 'pdf' | 'r12'>();
  readonly tituloIntegrado = input<string>();
  get integrado() {
    return this.documentoIntegrado() !== undefined;
  }
  get tipo(): RecursoEstudio['tipo'] {
    return this.enPrevia || this.integrado
      ? 'librillo'
      : this.route.snapshot.data['recurso'];
  }
  get enPrevia() {
    return (
      this.documentoPrevia() !== undefined ||
      (this.integrado && this.previaAdmin())
    );
  }
  get visorInmersivo() {
    return (
      this.tipo === 'librillo' && !this.enPrevia && !environment.librillosMenu
    );
  }
  readonly titulo = signal(
    this.tipo === 'psico' ? 'Psicotécnicos' : 'Edición interactiva',
  );
  readonly edicion = signal('');
  readonly edicionCambiada = signal(false);
  readonly url = signal<SafeResourceUrl | null>(null);
  readonly fallo = signal('');
  readonly borradorNoDisponible = signal(false);
  readonly borradorReiniciado = signal(false);
  readonly saliendo = signal(false);
  readonly recuperaciones = signal<RecuperacionR12[]>([]);
  readonly historialTextual = signal(false);
  readonly cargandoHistorialTextual = signal(false);
  readonly estadoHistorialTextual = signal('');
  readonly mostrarRecuperacion = signal(false);
  readonly borradoresPdfClasicos = signal<BorradorPdfLocal[]>([]);
  readonly cuadernosPdfAnteriores = signal<CuadernoPdfAnterior[]>([]);
  readonly hayCopiasAnteriores = computed(
    () =>
      !!(
        this.recuperaciones().length ||
        this.borradoresPdfClasicos().length ||
        this.cuadernosPdfAnteriores().length
      ),
  );
  readonly cuadernoPdfAnterior = signal<CuadernoPdfAnteriorDetalle | null>(
    null,
  );
  readonly cargandoCuadernoAnterior = signal(false);
  readonly errorCuadernoAnterior = signal(false);
  readonly notasCuadernoPdf = notasCuadernoPdf;
  private readonly progreso = signal<EstadoEstudio>('loading');
  private readonly reto = signal<EstadoEstudio>('ready');
  readonly estado = computed(
    () =>
      ESTADOS.find(
        (value) => value === this.progreso() || value === this.reto(),
      ) ?? 'loading',
  );
  readonly texto = computed(() => {
    if (this.borradorReiniciado())
      return 'Se ha reiniciado el progreso en otra pestaña.';
    if (this.edicionCambiada())
      return this.active?.edition === 'R12'
        ? 'El contenido ha cambiado. Tus cambios locales se conservan; la sincronización está detenida.'
        : 'Hay una nueva edición del documento.';
    return TEXTO[this.estado()];
  });
  readonly reintentarVisible = computed(
    () =>
      !(this.edicionCambiada() && this.active?.edition === 'R12') &&
      (this.borradorReiniciado() ||
        this.edicionCambiada() ||
        ['offline', 'error'].includes(this.estado())),
  );
  readonly mostrarEstado = computed(
    () =>
      this.url() !== null &&
      (this.tipo === 'librillo' ||
        this.reintentarVisible() ||
        this.estado() === 'limited'),
  );

  ngOnChanges(changes: SimpleChanges) {
    if (
      [
        'vistaEditorial',
        'documentoIntegrado',
        'documentoPrevia',
        'formatoIntegrado',
        'previaAdmin',
      ].some((key) => changes[key] && !changes[key].firstChange) &&
      (this.integrado || this.enPrevia)
    )
      void this.cargar();
  }

  ngOnInit() {
    const inmersivo = this.visorInmersivo;
    if (inmersivo) this.aula.activar();
    this.destroyRef.onDestroy(() => {
      ++this.secuenciaCarga;
      this.dispose();
      if (inmersivo) this.aula.desactivar();
    });
    this.auth.currentIdentity$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.active && !this.auth.isSessionCurrent(this.active.session))
          this.sesionCambiada();
      });
    if (this.enPrevia || this.integrado) {
      this.cargar();
    } else {
      combineLatest([
        this.route.paramMap,
        this.route.fragment,
        this.route.queryParamMap,
      ])
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.cargar());
    }
    setTimeout(() => this.volverButton()?.nativeElement.focus());
  }

  private dispose() {
    const previous = this.active;
    this.active = undefined;
    previous?.capacidades?.cerrar();
    previous?.pdf?.cerrar();
    previous?.cancel.next();
    previous?.cancel.complete();
    previous?.flush?.();
    if (previous?.objectUrl) URL.revokeObjectURL(previous.objectUrl);
    this.url.set(null);
    this.recuperaciones.set([]);
    this.historialTextual.set(false);
    this.cargandoHistorialTextual.set(false);
    this.estadoHistorialTextual.set('');
    this.mostrarRecuperacion.set(false);
    this.borradoresPdfClasicos.set([]);
    this.cuadernosPdfAnteriores.set([]);
    this.cuadernoPdfAnterior.set(null);
    this.cargandoCuadernoAnterior.set(false);
    this.errorCuadernoAnterior.set(false);
  }

  private sesionCambiada() {
    ++this.secuenciaCarga;
    this.dispose();
    this.fallo.set(
      'Tu sesión ha cambiado. Vuelve a abrir el visor desde tu cuenta.',
    );
  }

  async cargar() {
    const numero = ++this.secuenciaCarga;
    if (this.active && this.url() && this.vigente(this.active))
      await this.guardarAntesDeSalir();
    if (numero !== this.secuenciaCarga) return;
    this.dispose();
    this.fallo.set('');
    this.alternativaPdf.set(false);
    this.avisoLegacy.set(false);
    this.edicion.set('');
    this.edicionCambiada.set(false);
    this.progreso.set('loading');
    this.reto.set('ready');
    this.borradorNoDisponible.set(false);
    this.borradorReiniciado.set(false);
    this.recuperaciones.set([]);
    this.mostrarRecuperacion.set(false);
    const session = this.auth.sessionSnapshot();
    const userId = usuarioIdDeSubject(session.sub);
    if (!session.authenticated || userId === null) {
      this.fallo.set('Inicia sesión para abrir el visor.');
      return;
    }
    const documentoId = usuarioIdDeSubject(
      this.documentoIntegrado() ??
        this.documentoPrevia() ??
        this.route.snapshot.paramMap.get('documentoId'),
    );
    if (this.tipo === 'librillo' && documentoId === null) {
      this.fallo.set('El documento no está disponible.');
      return;
    }
    const recurso: RecursoEstudio =
      this.tipo === 'psico'
        ? { tipo: 'psico' }
        : { tipo: 'librillo', documentoId: documentoId! };
    const data: InstanciaEstudio = {
      session,
      userId,
      recurso,
      instance: crypto.randomUUID(),
      scope: ambitoBorrador(
        userId,
        session.isImpersonating,
        recurso,
        this.formatoIntegrado(),
      ),
      cancel: new Subject<void>(),
      lastRequest: 0,
      preview: this.enPrevia,
      escrituras: new Set(),
    };
    this.active = data;
    void this.abrir(data);
  }

  private async abrir(data: InstanciaEstudio) {
    try {
      const recurso = data.recurso;
      let formato: 'pdf' | 'r12' = this.formatoIntegrado();
      if (!this.integrado && recurso.tipo === 'librillo') {
        try {
          const arbol = await firstValueFrom(
            this.documentos
              .getDocumentTree$()
              .pipe(takeUntil(data.cancel), timeout(15000)),
          );
          const doc = arbol
            .flatMap((m) => m.temas)
            .flatMap((t) => t.documentos)
            .find((d) => d.id === recurso.documentoId);
          if (doc)
            formato =
              doc.isDownloadable &&
              /\.pdf(?:$|[?#])/i.test(doc.fileName || doc.url || '') &&
              (this.configCampus.isModuloHabilitado(
                ModuloApp.LIBRILLO_PDF_INTERACTIVO,
              ) ||
                !doc.librillo ||
                doc.librillo.edicion === 'R12')
                ? 'pdf'
                : 'r12';
          else if (this.route.snapshot.queryParamMap.get('vista') === 'pdf')
            formato = 'pdf';
        } catch {
          if (this.route.snapshot.queryParamMap.get('vista') === 'pdf')
            formato = 'pdf';
        }
      }
      let meta =
        recurso.tipo === 'librillo' && formato !== 'pdf'
          ? this.integrado && data.preview
            ? {
                documentoId: recurso.documentoId,
                edicion: 'R12',
                titulo: this.tituloIntegrado(),
              }
            : await firstValueFrom(
                this.api
                  .librillo(recurso.documentoId)
                  .pipe(takeUntil(data.cancel), timeout(15000)),
              ).catch((error) => {
                // Una ruta dinámica puede apuntar a un PDF sin catálogo R12/R07.
                // La descarga autorizada comprueba de nuevo el acceso al original.
                if (
                  !this.integrado &&
                  error instanceof HttpErrorResponse &&
                  error.status === 404
                ) {
                  formato = 'pdf';
                  return null;
                }
                throw error;
              })
          : null;
      if (!this.vigente(data)) return;

      if (
        recurso.tipo === 'librillo' &&
        (formato === 'pdf' || meta?.edicion === 'R12')
      ) {
        const contexto: ContextoEstudioV2 = {
          formato,
          previa: data.preview
            ? (this.vistaEditorial() ?? 'publicada')
            : undefined,
        };
        if (formato === 'pdf') {
          if (
            !this.configCampus.isModuloHabilitado(
              ModuloApp.LIBRILLO_PDF_INTERACTIVO,
            )
          ) {
            this.alternativaPdf.set(true);
            throw new Error('Módulo PDF clásico');
          }
          data.scope = ambitoBorrador(
            data.userId,
            data.session.isImpersonating,
            recurso,
            'pdf',
          );
          data.edition = 'R12';
          const { archivo, revision } = await firstValueFrom(
            this.documentos
              .descargarConRevision$(recurso.documentoId, data.preview)
              .pipe(takeUntil(data.cancel), timeout(30000)),
          );
          if (!this.vigente(data)) return;
          if (!revision || !/^[a-f0-9]{64}$/.test(revision)) {
            this.alternativaPdf.set(true);
            throw new Error('Falta la revisión PDF');
          }
          contexto.revision = revision;
          data.pdf = new ProveedorPdfLibrillo(revision, () =>
            this.vigente(data),
          );
          await data.pdf.abrir(archivo);
        }
        if (!this.vigente(data)) return;
        try {
          const metadata = await firstValueFrom(
            this.api
              .metadata(recurso, contexto)
              .pipe(takeUntil(data.cancel), timeout(15000)),
          );
          if (!this.vigente(data)) return;
          if (
            metadata.versionMotor !== 2 ||
            metadata.formato !== formato ||
            typeof metadata.titulo !== 'string' ||
            !metadata.titulo ||
            typeof metadata.revisionContenido !== 'string' ||
            !metadata.revisionContenido ||
            metadata.revisionContenido.length > 200 ||
            !metadata.capacidades ||
            !['practica', 'cuaderno', 'retos', 'editor'].every(
              (key) =>
                typeof metadata.capacidades[
                  key as keyof MetadataEstudioV2['capacidades']
                ] === 'boolean',
            ) ||
            (data.pdf && metadata.paginas !== data.pdf.paginas)
          )
            throw new Error('Metadata V2 incompatible');
          data.metadata = metadata;
          data.v2 = {
            ...contexto,
            revision:
              formato === 'pdf'
                ? contexto.revision
                : metadata.revisionContenido,
          };
          meta = {
            documentoId: recurso.documentoId,
            edicion: 'R12',
            titulo: metadata.titulo,
          };
        } catch (error) {
          if (!this.vigente(data)) return;
          const ausente =
            error instanceof HttpErrorResponse &&
            (error.status === 501 ||
              (error.status === 404 &&
                typeof error.error?.message === 'string' &&
                /^Cannot GET .*\/estudio(?:\?|$)/.test(error.error.message)));
          if (!ausente) throw error;
          if (formato === 'pdf') {
            this.alternativaPdf.set(true);
            throw error;
          }
          this.avisoLegacy.set(true);
        }
      }
      if (
        recurso.tipo === 'librillo' &&
        (meta?.documentoId !== recurso.documentoId ||
          !meta.edicion ||
          !meta.titulo)
      )
        throw new Error('Edición interactiva no disponible');
      data.edition = meta?.edicion;
      const html = await firstValueFrom(
        (data.v2
          ? this.api.htmlV2(recurso, data.v2)
          : this.api.html(recurso, data.edition, this.integrado && data.preview)
        ).pipe(takeUntil(data.cancel), timeout(15000)),
      );
      if (data.v2) {
        const revisionHtml = new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('meta[name="tf-librillo-contenido"]')
          ?.getAttribute('content');
        if (revisionHtml !== data.metadata?.revisionContenido)
          throw new Error('La revisión del motor ha cambiado');
      }
      let drafts: Record<string, string> = data.preview
        ? {}
        : await leerBorradores(data.scope, recurso).catch(() => {
            if (this.vigente(data)) this.borradorNoDisponible.set(true);
            return {};
          });
      if (!this.vigente(data)) return;
      if (data.edition === 'R12' && !data.preview) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const revision = doc
          .querySelector('meta[name="tf-librillo-contenido"]')
          ?.getAttribute('content');
        if (!revision || revision.length > 200 || /[\r\n]/.test(revision))
          throw new Error('Falta la revisión del contenido');
        if (data.metadata && revision !== data.metadata.revisionContenido)
          throw new Error('La revisión del motor ha cambiado');
        data.contenido = revision;
        const scopeGlobal = ambitoGlobalR12(
          data.userId,
          data.session.isImpersonating,
        );
        let globales: Record<string, string> = {};
        try {
          globales = await leerGlobalesR12(scopeGlobal);
          // Claves que versiones anteriores guardaron por documento: promoverlas
          // solo si son más recientes que la copia compartida.
          for (const tipo of ['exam', 'soc'] as const) {
            if (!this.vigente(data)) return;
            const clave = 'r12:tf-librillo:' + tipo;
            if (drafts[clave]) {
              try {
                globales[clave] = await escribirGlobalR12(
                  scopeGlobal,
                  tipo,
                  drafts[clave],
                );
              } catch {
                /* Un registro antiguo inválido no reemplaza la copia global. */
              }
            }
          }
        } catch {
          this.borradorNoDisponible.set(true);
        }
        if (!this.vigente(data)) return;
        const anterior = drafts['r12:contenido'];
        if (anterior && anterior !== revision) {
          await cambiarRevisionR12(
            data.scope,
            anterior,
            revision,
            drafts['reinicio'] ?? null,
          );
          drafts = await leerBorradores(data.scope, recurso);
        } else if (
          !anterior &&
          Object.keys(drafts).some((k) => k.startsWith('r12:'))
        ) {
          this.edicionCambiada.set(true);
          this.fallo.set(
            'No se puede identificar la revisión de los cambios locales. Se conservan para su recuperación.',
          );
          return;
        } else if (!anterior) {
          try {
            await activarR12DesdeR07(
              data.scope,
              revision,
              drafts['reinicio'] ?? null,
            );
            drafts = await leerBorradores(data.scope, recurso);
          } catch (error) {
            if (error instanceof BorradorReiniciado) throw error;
            this.borradorNoDisponible.set(true);
            if (
              Object.keys(drafts).some((k) =>
                /^(?:estado|sync|[ni]\d{1,20})$/.test(k),
              )
            )
              throw error;
          }
        }
        // Un borrado iniciado sin red debe alcanzar el servidor antes de leer
        // el progreso de la nueva edición o podrían reaparecer datos borrados.
        let marca: { borrado?: unknown; pendiente?: unknown } = {};
        try {
          marca = JSON.parse(drafts['reinicio'] ?? '{}');
        } catch {}
        if (marca.pendiente === true) {
          const borrado = marca.borrado;
          if (
            typeof borrado !== 'number' ||
            !Number.isSafeInteger(borrado) ||
            borrado < 0
          )
            throw new Error('Generación de borrado inválida');
          try {
            const resultado = await firstValueFrom(
              this.api
                .ejecutar(
                  recurso,
                  {
                    method: 'POST',
                    path: '/guardar',
                    body: { borrar: true, borrado },
                  },
                  data.edition,
                  revision,
                  data.v2,
                )
                .pipe(takeUntil(data.cancel), timeout(15000)),
            );
            if (
              !registro(resultado) ||
              !Number.isSafeInteger(resultado['borrado']) ||
              (resultado['borrado'] as number) <= borrado
            )
              throw new Error('Reinicio inválido');
            await reiniciarBorradoresLibrillo(
              data.scope,
              drafts['reinicio'] ?? null,
              resultado['borrado'],
              false,
              undefined,
            );
            drafts = await leerBorradores(data.scope, recurso);
          } catch {
            this.fallo.set(
              'Hay un borrado pendiente. Conecta el dispositivo y vuelve a intentarlo.',
            );
            return;
          }
        }
        const recuperaciones: RecuperacionR12[] = await leerRecuperacionesR12(
          data.scope,
        ).catch(() => {
          this.borradorNoDisponible.set(true);
          return [];
        });
        if (!this.vigente(data)) return;
        if (data.v2?.formato === 'pdf' && !data.session.isImpersonating) {
          // Solo lectura: no mezclar la geometría ni escribir en el ámbito anterior.
          const previo = ambitoBorrador(data.userId, false, recurso, 'r12');
          try {
            const historial = await leerRecuperacionesR12(previo);
            const antiguo = await leerBorradores(previo, recurso);
            recuperaciones.push(...historial);
            if (
              Object.keys(antiguo).some(
                (k) => k !== 'r12:contenido' && k !== 'reinicio',
              )
            ) {
              recuperaciones.push({
                revision: antiguo['r12:contenido'] || 'anterior',
                fecha: 0,
                datos: antiguo,
                pendiente: true,
              });
            }
          } catch {
            /* La copia anterior no impide abrir el documento. */
          }
        }
        if (!this.vigente(data)) return;
        this.recuperaciones.set(recuperaciones.filter((r) => r.pendiente));
        Object.assign(drafts, globales);
        if (!this.vigente(data)) return;
        data.capacidades = new CapacidadesEstudioR12(
          () => this.vigente(data),
          (aviso) => this.enviar(data, 'voz', aviso),
        );
      }
      if (meta?.titulo) {
        this.titulo.set(meta.titulo);
        this.edicion.set(meta.edicion);
      }
      const imagenes =
        recurso.tipo === 'psico' ? await imagenesPerfilEstudio() : {};
      const logoR12 =
        data.edition === 'R12'
          ? await logoR12Estudio(this.configCampus.appConfig().logoUrl)
          : undefined;
      if (!this.vigente(data)) return;
      let page = prepararDocumentoEstudio(
        html,
        recurso,
        {
          origin: window.location.origin,
          instance: data.instance,
          edition: meta?.edicion ?? '',
          versionMotor: data.v2 ? 2 : undefined,
          accionesExtra: data.v2 ? this.accionesExtra() : undefined,
          drafts,
          preview: data.preview,
          previaPublicada: data.preview,
          formato: data.v2?.formato,
          editorialPdf:
            data.preview && data.pdf ? this.vistaEditorial() : undefined,
          capacidades: data.metadata?.capacidades,
          logoR12,
          pdfOriginal: this.pdfOriginalDisponible(),
          pagina: this.integrado
            ? (usuarioIdDeSubject(
                this.route.snapshot.queryParamMap.get('pagina'),
              ) ?? undefined)
            : undefined,
          apariencia: aparienciaEstudio(this.apariencia.preference()),
        },
        imagenes,
      );
      if (
        data.preview &&
        data.v2?.formato === 'r12' &&
        this.vistaEditorial() === 'borrador'
      ) {
        page = adaptarSeleccionEditorial(page, {
          instance: data.instance,
          origin: location.origin,
          revision: data.v2.revision!,
          editar: true,
          soloMaterial: true,
          versionMotor: 2,
          posicion: {
            hoja: Math.min(
              this.hojaEditorial,
              Math.max(
                0,
                (data.metadata?.paginas ?? this.paginasEditorial() ?? 1) - 1,
              ),
            ),
            desplazamiento: 0,
          },
        });
      }
      const fragment = this.route.snapshot.fragment;
      const q =
        recurso.tipo === 'psico' &&
        fragment?.startsWith('q=') &&
        REFERENCIA_PSICO.test(fragment.slice(2))
          ? '#' + fragment
          : '';
      data.objectUrl = URL.createObjectURL(
        new Blob([page], { type: 'text/html;charset=utf-8' }),
      );
      this.url.set(
        this.sanitizer.bypassSecurityTrustResourceUrl(data.objectUrl + q),
      );
      this.historialTextual.set(this.puedeRecuperarPdf(data));
      this.estadoHistorialTextual.set('');
      if (this.puedeRecuperarPdf(data)) void this.cargarRecuperacionPdf(data);
      if (
        data.pdf &&
        this.vistaEditorial() &&
        data.preview &&
        recurso.tipo === 'librillo'
      )
        this.edicionPdfCargada.emit({
          doc: recurso.documentoId,
          revision: data.pdf.revision,
        });
    } catch (error) {
      if (!this.vigente(data)) return;
      const status =
        error instanceof HttpErrorResponse ? error.status : undefined;
      this.fallo.set(
        this.alternativaPdf()
          ? 'El motor PDF común no está disponible para este archivo. Puedes abrir el visor PDF clásico.'
          : status === 403 || status === 404
            ? 'Este contenido no está disponible para tu cuenta.'
            : 'No se pudo abrir el visor. Vuelve a intentarlo.',
      );
    }
  }

  async consultarHistorialTextual() {
    const data = this.active;
    if (
      !data ||
      !this.puedeRecuperarPdf(data) ||
      this.cargandoHistorialTextual()
    )
      return;
    this.cargandoHistorialTextual.set(true);
    this.estadoHistorialTextual.set('');
    try {
      const contexto: ContextoEstudioV2 = { formato: 'r12' };
      const metadata = await firstValueFrom(
        this.api
          .metadata(data.recurso, contexto)
          .pipe(takeUntil(data.cancel), timeout(15000)),
      );
      contexto.revision = metadata.revisionContenido;
      const indice = await firstValueFrom(
        this.api
          .ejecutar(
            data.recurso,
            { method: 'GET', path: '/indice' },
            'R12',
            contexto.revision,
            contexto,
          )
          .pipe(takeUntil(data.cancel), timeout(15000)),
      );
      if (!registro(indice) || !registro(indice['partes']))
        throw new Error('Índice no disponible');
      const claves = Object.keys(indice['partes']).filter((k) =>
        /^(?:prog|subr|preg|pos|(?:tinta|notas)\d{1,20}|img[a-z0-9]{4,20})$/.test(
          k,
        ),
      );
      const partes: Record<string, string> = {};
      for (let i = 0; i < claves.length; i += 64) {
        const lectura = await firstValueFrom(
          this.api
            .ejecutar(
              data.recurso,
              {
                method: 'POST',
                path: '/leer',
                body: { nombres: claves.slice(i, i + 64) },
              },
              'R12',
              contexto.revision,
              contexto,
            )
            .pipe(takeUntil(data.cancel), timeout(15000)),
        );
        if (!registro(lectura) || !registro(lectura['partes']))
          throw new Error('Copia no disponible');
        for (const [k, v] of Object.entries(lectura['partes']))
          if (registro(v) && typeof v['j'] === 'string') partes[k] = v['j'];
      }
      if (!this.puedeRecuperarPdf(data)) return;
      if (!Object.keys(partes).length) {
        this.estadoHistorialTextual.set(
          'No hay trabajo anterior guardado en el servidor.',
        );
        return;
      }
      this.recuperaciones.update((x) => [
        ...x,
        {
          revision: contexto.revision!,
          fecha: 0,
          datos: partes,
          pendiente: true,
        },
      ]);
      this.mostrarRecuperacion.set(true);
      this.historialTextual.set(false);
    } catch (e) {
      if (this.puedeRecuperarPdf(data))
        this.estadoHistorialTextual.set(
          e instanceof HttpErrorResponse && e.status === 404
            ? 'No hay copia anterior disponible.'
            : 'No se pudo consultar la copia anterior. Vuelve a intentarlo.',
        );
    } finally {
      if (this.vigente(data)) this.cargandoHistorialTextual.set(false);
    }
  }

  private puedeRecuperarPdf(data: InstanciaEstudio) {
    return (
      this.vigente(data) &&
      !data.preview &&
      !data.session.isImpersonating &&
      data.recurso.tipo === 'librillo' &&
      data.v2?.formato === 'pdf' &&
      !!data.v2.revision
    );
  }

  private async cargarRecuperacionPdf(data: InstanciaEstudio) {
    if (
      !this.puedeRecuperarPdf(data) ||
      data.recurso.tipo !== 'librillo' ||
      !data.v2
    )
      return;
    try {
      this.borradoresPdfClasicos.set(
        leerBorradoresPdfClasicos(
          window.localStorage,
          data.userId,
          data.recurso.documentoId,
        ),
      );
    } catch {
      // La falta de acceso al almacenamiento no impide abrir el lector.
    }
    if (!data.metadata?.capacidades.cuaderno) return;
    try {
      const anteriores = await firstValueFrom(
        this.api
          .cuadernosPdfAnteriores(data.recurso, data.v2)
          .pipe(takeUntil(data.cancel), timeout(15000)),
      );
      if (!this.puedeRecuperarPdf(data)) return;
      this.cuadernosPdfAnteriores.set(
        anteriores.filter(
          (item) =>
            esRevisionPdf(item.revision) && item.revision !== data.v2?.revision,
        ),
      );
    } catch {
      // Este historial complementario no interrumpe el lector.
    }
  }

  async consultarCuadernoPdfAnterior(revision: string) {
    const data = this.active;
    if (
      !data ||
      !this.puedeRecuperarPdf(data) ||
      !data.v2 ||
      this.cargandoCuadernoAnterior() ||
      !this.cuadernosPdfAnteriores().some((item) => item.revision === revision)
    )
      return;
    this.cargandoCuadernoAnterior.set(true);
    this.cuadernoPdfAnterior.set(null);
    this.errorCuadernoAnterior.set(false);
    try {
      const copia = await firstValueFrom(
        this.api
          .cuadernoPdfAnterior(data.recurso, data.v2, revision)
          .pipe(takeUntil(data.cancel), timeout(15000)),
      );
      if (!this.puedeRecuperarPdf(data)) return;
      if (copia.revision !== revision || !Array.isArray(copia.partes))
        throw new Error('Cuaderno anterior inválido');
      this.cuadernoPdfAnterior.set(copia);
    } catch {
      if (this.puedeRecuperarPdf(data)) this.errorCuadernoAnterior.set(true);
    } finally {
      if (this.puedeRecuperarPdf(data))
        this.cargandoCuadernoAnterior.set(false);
    }
  }

  descargarBorradorPdfClasico(copia: BorradorPdfLocal) {
    const data = this.active;
    if (
      data &&
      this.puedeRecuperarPdf(data) &&
      this.borradoresPdfClasicos().includes(copia)
    )
      this.descargarCopia(copia, 'borrador-pdf-clasico.json');
  }

  descargarCuadernoPdfAnterior(copia: CuadernoPdfAnteriorDetalle) {
    const data = this.active;
    if (
      data &&
      this.puedeRecuperarPdf(data) &&
      this.cuadernoPdfAnterior() === copia
    )
      this.descargarCopia(copia, 'cuaderno-pdf-anterior.json');
  }

  textosRecuperables(recuperacion: RecuperacionR12): string[] {
    const textos: string[] = [];
    for (const [clave, valor] of Object.entries(recuperacion.datos)) {
      try {
        let dato = JSON.parse(valor);
        if (typeof dato === 'string') dato = JSON.parse(dato);
        if (/(:n-?\d+|^notas\d+)$/.test(clave) && Array.isArray(dato.t))
          for (const nota of dato.t)
            if (typeof nota?.x === 'string' && nota.x.trim())
              textos.push(nota.x);
        if (
          (clave.endsWith(':r12') ||
            /:pdf:[a-f0-9]{64}$/.test(clave) ||
            clave === 'r07:estado') &&
          dato &&
          typeof dato === 'object'
        ) {
          for (const q of [
            ...(Array.isArray(dato.myq) ? dato.myq : []),
            ...(Array.isArray(dato.myc) ? dato.myc : []),
          ])
            if (typeof q?.q === 'string' && q.q.trim())
              textos.push(
                [q.q, q.c, ...(Array.isArray(q.o) ? q.o : [])]
                  .filter((v) => typeof v === 'string' && v.trim())
                  .join('\n'),
              );
            else if (typeof q?.f === 'string' && q.f.trim())
              textos.push(
                [q.f, q.r, q.n]
                  .filter((v) => typeof v === 'string' && v.trim())
                  .join('\n'),
              );
        }
      } catch {
        /* Claves no textuales se conservan en el archivo. */
      }
    }
    return textos;
  }

  descargarRecuperacion(recuperacion: RecuperacionR12) {
    if (
      this.active &&
      this.vigente(this.active) &&
      this.recuperaciones().includes(recuperacion)
    )
      this.descargarCopia(recuperacion, 'trabajo-personal-librillo.json');
  }

  private descargarCopia(copia: unknown, nombre: string) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(copia)], { type: 'application/json' }),
    );
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private vigente(data: InstanciaEstudio) {
    if (this.active !== data) return false;
    if (this.auth.isSessionCurrent(data.session)) return true;
    this.sesionCambiada();
    return false;
  }

  recibir(event: MessageEvent): void {
    const active = this.active;
    const frame = this.frame()?.nativeElement.contentWindow;
    if (
      !active ||
      !frame ||
      !mensajeDeInstancia(event, frame, active.instance) ||
      (active.v2 !== undefined && event.data['versionMotor'] !== 2) ||
      !this.vigente(active)
    )
      return;
    const msg = event.data;
    const type = msg['type'];
    if (type === 'r12-editor') {
      if (
        !active.preview ||
        active.v2?.formato !== 'r12' ||
        this.vistaEditorial() !== 'borrador' ||
        msg['revision'] !== active.v2.revision
      )
        return;
      const posicion = msg['posicion'];
      if (
        registro(posicion) &&
        Number.isSafeInteger(posicion['hoja']) &&
        Number(posicion['hoja']) >= 0 &&
        Number(posicion['hoja']) <
          (active.metadata?.paginas ?? this.paginasEditorial() ?? 0)
      )
        this.hojaEditorial = Number(posicion['hoja']);
      if (
        msg['accion'] === 'editar-item' &&
        ['test', 'cards', 'datos'].includes(String(msg['tipo'])) &&
        typeof msg['id'] === 'string' &&
        msg['id'].length <= 200
      ) {
        this.editarItemPdf.emit({
          tipo: msg['tipo'] as 'test' | 'cards' | 'datos',
          id: msg['id'],
        });
      }
      if (msg['accion'] === 'sin-seleccion') this.seleccionTextualVacia.emit();
      const s = msg['seleccion'];
      if (
        msg['accion'] === 'seleccion' &&
        registro(s) &&
        ['hoja', 'bloque', 'inicio', 'fin'].every(
          (k) => Number.isSafeInteger(s[k]) && Number(s[k]) >= 0,
        ) &&
        Number(s['hoja']) <
          (active.metadata?.paginas ?? this.paginasEditorial() ?? 0) &&
        Number(s['fin']) > Number(s['inicio']) &&
        Number(s['fin']) - Number(s['inicio']) <= 5000
      ) {
        this.seleccionTextual.emit({
          hoja: Number(s['hoja']),
          bloque: Number(s['bloque']),
          inicio: Number(s['inicio']),
          fin: Number(s['fin']),
        });
      }
      return;
    }
    if (type === 'r12-extra') {
      const accion = msg['accion'] as AccionDocumentoR12;
      if (
        active.v2 &&
        active.recurso.tipo === 'librillo' &&
        this.accionesExtra().includes(accion)
      )
        this.accionDocumentoR12.emit(accion);
      return;
    }
    if (type === 'r12-apariencia' || type === 'r12-navegacion') {
      if (active.edition !== 'R12' || active.recurso.tipo !== 'librillo')
        return;
      if (type === 'r12-apariencia') {
        if (isAppearancePreference(msg['preferencia'])) {
          this.apariencia.setPreference(msg['preferencia']);
          this.actualizarApariencia();
        }
      } else if (
        msg['accion'] === 'volver' ||
        msg['accion'] === 'pdf' ||
        (msg['accion'] === 'r12' && active.pdf && this.pdfOriginalDisponible())
      ) {
        if (
          msg['accion'] === 'pdf' &&
          !(this.integrado
            ? this.pdfOriginalDisponible()
            : this.parametrosPdfOriginal)
        )
          return;
        if (this.integrado || this.enPrevia)
          this.navegacionR12.emit(msg['accion']);
        else if (msg['accion'] === 'volver') void this.volver();
        else void this.abrirPdfOriginal();
      }
      return;
    }
    if (type === 'appearance-ready') {
      this.actualizarApariencia();
      return;
    }
    if (type === 'flushed') {
      active.flush?.();
      return;
    }
    if (type === 'status') {
      const estado = msg['estado'] as EstadoEstudio;
      const canal = msg['canal'] as CanalEstudio;
      if (!ESTADOS.includes(estado)) return;
      if (canal === 'progreso') this.progreso.set(estado);
      if (canal === 'reto' && active.recurso.tipo === 'psico')
        this.reto.set(estado);
      return;
    }
    const id = msg['id'];
    if (
      (type !== 'api' &&
        type !== 'draft' &&
        type !== 'draft-reset' &&
        type !== 'resumen-r12' &&
        type !== 'global-r12' &&
        type !== 'capability') ||
      typeof id !== 'number' ||
      !Number.isSafeInteger(id) ||
      id <= active.lastRequest
    )
      return;
    active.lastRequest = id;
    if (
      active.preview &&
      !(
        type === 'capability' &&
        active.pdf &&
        registro(msg['args']) &&
        (msg['args']['op'] === 'pdf-pagina' ||
          (active.v2?.previa === 'borrador' &&
            this.vistaEditorial() === 'borrador' &&
            ['pdf-seleccion', 'pdf-editar-item'].includes(
              String(msg['args']['op']),
            )))
      )
    ) {
      this.enviar(active, 'reply', { id, status: 403, result: null });
      return;
    }
    const respuesta = this.responder(active, type, id, msg['args']);
    if (type !== 'api' && type !== 'capability') {
      active.escrituras.add(respuesta);
      void respuesta.finally(() => active.escrituras.delete(respuesta));
    }
  }

  private async responder(
    data: InstanciaEstudio,
    type:
      | 'api'
      | 'draft'
      | 'draft-reset'
      | 'resumen-r12'
      | 'global-r12'
      | 'capability',
    id: number,
    args: unknown,
  ) {
    let response: RespuestaPuente;
    try {
      if (
        type === 'capability' &&
        registro(args) &&
        args['op'] === 'pdf-pagina'
      ) {
        const solicitud = solicitudPaginaPdf(args, data.pdf?.paginas ?? 0);
        if (!solicitud || !data.pdf) {
          this.enviar(data, 'reply', { id, status: 400, result: null });
          return;
        }
        response = { status: 200, result: await data.pdf.pagina(solicitud) };
      } else if (
        type === 'capability' &&
        registro(args) &&
        (args['op'] === 'pdf-seleccion' || args['op'] === 'pdf-editar-item')
      ) {
        if (
          !data.pdf ||
          !data.preview ||
          data.v2?.previa !== 'borrador' ||
          this.vistaEditorial() !== 'borrador' ||
          !data.metadata?.capacidades.editor
        ) {
          this.enviar(data, 'reply', { id, status: 403, result: null });
          return;
        }
        if (args['op'] === 'pdf-editar-item') {
          const { tipo, id: itemId } = args;
          if (
            (tipo !== 'test' &&
              tipo !== 'cards' &&
              tipo !== 'datos' &&
              tipo !== 'marca') ||
            typeof itemId !== 'string' ||
            !/^[\w.:-]{1,160}$/.test(itemId)
          ) {
            this.enviar(data, 'reply', { id, status: 400, result: null });
            return;
          }
          this.editarItemPdf.emit({ tipo, id: itemId });
        } else {
          const { pagina, rectangulos, fragmento } = args;
          const unidad = (n: unknown): n is number =>
            typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
          if (
            typeof pagina !== 'number' ||
            !Number.isSafeInteger(pagina) ||
            pagina < 1 ||
            pagina > data.pdf.paginas ||
            typeof fragmento !== 'string' ||
            fragmento.length > 5000 ||
            !Array.isArray(rectangulos) ||
            !rectangulos.length ||
            rectangulos.length > 128 ||
            !rectangulos.every(
              (r) =>
                registro(r) &&
                unidad(r['x']) &&
                unidad(r['y']) &&
                unidad(r['ancho']) &&
                unidad(r['alto']) &&
                r['ancho'] > 0 &&
                r['alto'] > 0 &&
                r['x'] + r['ancho'] <= 1.000001 &&
                r['y'] + r['alto'] <= 1.000001,
            )
          ) {
            this.enviar(data, 'reply', { id, status: 400, result: null });
            return;
          }
          this.seleccionPdf.emit({
            pagina,
            fragmento,
            rectangulos: rectangulos.map((r: RectanguloPdf) => ({
              x: r.x,
              y: r.y,
              ancho: r.ancho,
              alto: r.alto,
            })),
          });
        }
        response = { status: 204, result: null };
      } else if (
        type === 'capability' &&
        registro(args) &&
        args['op'] === 'pdf-cuaderno'
      ) {
        if (
          !data.pdf ||
          !data.v2 ||
          data.preview ||
          !data.metadata?.capacidades.cuaderno
        ) {
          this.enviar(data, 'reply', { id, status: 403, result: null });
          return;
        }
        response = {
          status: 200,
          result: await firstValueFrom(
            this.api
              .cuadernoPdf(data.recurso, data.v2)
              .pipe(takeUntil(data.cancel), timeout(15000)),
          ),
        };
      } else if (
        type === 'capability' ||
        type === 'resumen-r12' ||
        type === 'global-r12'
      ) {
        if (
          !registro(args) ||
          data.edition !== 'R12' ||
          data.recurso.tipo !== 'librillo' ||
          data.preview ||
          !data.contenido ||
          this.edicionCambiada() ||
          this.borradorReiniciado()
        ) {
          this.enviar(data, 'reply', { id, status: 403, result: null });
          return;
        }
        if (type === 'capability') {
          if (!data.capacidades) throw new Error('unavailable');
          response = {
            status: 200,
            result: await data.capacidades.ejecutar(args),
          };
        } else if (type === 'resumen-r12') {
          const marca = args['reinicio'];
          if (
            !validarResumenR12(args['resumen']) ||
            (marca !== null && (typeof marca !== 'string' || marca.length > 64))
          ) {
            this.enviar(data, 'reply', { id, status: 400, result: null });
            return;
          }
          await escribirResumenR12(
            data.scope,
            data.contenido,
            marca,
            args['resumen'],
          );
          response = { status: 204, result: null };
        } else {
          const tipo = tipoGlobalR12(args['key']);
          if (!tipo) {
            this.enviar(data, 'reply', { id, status: 400, result: null });
            return;
          }
          const result = await escribirGlobalR12(
            ambitoGlobalR12(data.userId, data.session.isImpersonating),
            tipo,
            args['value'],
          );
          response = { status: 200, result };
        }
      } else if (type !== 'api') {
        if (!registro(args)) throw new Error('Borrador inválido');
        if (type === 'draft') {
          if (
            args['key'] === 'r12:resumen' ||
            (args['pendienteR12'] !== undefined && data.edition !== 'R12') ||
            (typeof args['key'] === 'string' &&
              args['key'].startsWith('r12:') &&
              tipoGlobalR12(args['key'].slice(4)))
          ) {
            this.enviar(data, 'reply', { id, status: 400, result: null });
            return;
          }
          await escribirBorrador(
            data.scope,
            data.recurso,
            args['key'],
            args['value'],
            args['reinicio'],
            args['pendienteR12'],
          );
        } else if (data.recurso.tipo === 'librillo') {
          await reiniciarBorradoresLibrillo(
            data.scope,
            args['anterior'],
            args['borrado'],
            args['pendiente'],
            args['estado'],
          );
        } else {
          this.enviar(data, 'reply', { id, status: 400, result: null });
          return;
        }
        response = { status: 204, result: null };
      } else {
        const op = operacionEstudio(
          data.recurso,
          args,
          data.edition,
          data.v2 ? 2 : undefined,
        );
        if (
          !op ||
          (op.path === '/retos' &&
            data.metadata &&
            !data.metadata.capacidades.retos)
        ) {
          this.enviar(data, 'reply', { id, status: 400, result: null });
          return;
        }
        if (
          data.edition === 'R12' &&
          this.edicionCambiada() &&
          op.path !== '/retos'
        ) {
          this.enviar(data, 'reply', {
            id,
            status: 409,
            result: { error: 'librillo_contenido_obsoleto' },
          });
          return;
        }
        const result = await firstValueFrom(
          this.api
            .ejecutar(data.recurso, op, data.edition, data.contenido, data.v2)
            .pipe(takeUntil(data.cancel), timeout(15000)),
        );
        if (data.recurso.tipo === 'psico' && op.path === '/me') {
          if (
            !registro(result) ||
            usuarioIdDeSubject(result['id']) !== data.userId
          ) {
            this.sesionCambiada();
            return;
          }
          const { id: _, name: __, admin: ___, ...perfil } = result;
          response = { status: 200, result: perfil };
        } else {
          response = { status: 200, result };
        }
      }
    } catch (error) {
      if (!this.vigente(data)) return;
      if (type === 'capability') {
        if (
          registro(args) &&
          typeof args['op'] === 'string' &&
          args['op'].startsWith('pdf-')
        ) {
          const status =
            error instanceof HttpErrorResponse
              ? error.status
              : error instanceof Error && error.message === 'cancelled'
                ? 409
                : 500;
          this.enviar(data, 'reply', {
            id,
            status,
            result: { razon: status === 409 ? 'cancelled' : 'unavailable' },
          });
          return;
        }
        this.enviar(data, 'reply', {
          id,
          status: 403,
          result: {
            razon:
              error instanceof Error && error.message === 'unavailable'
                ? 'unavailable'
                : 'not_granted',
          },
        });
        return;
      }
      if (error instanceof BorradorReiniciado) {
        this.borradorReiniciado.set(true);
        data.capacidades?.cerrar();
        this.enviar(data, 'reply', { id, status: 409, result: null });
        return;
      }
      if (type !== 'api') this.borradorNoDisponible.set(true);
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      const conflicto =
        status === 409 &&
        error instanceof HttpErrorResponse &&
        registro(error.error)
          ? error.error
          : null;
      const nuevoBorrado =
        conflicto?.['error'] === 'librillo_reiniciado' &&
        typeof conflicto['borrado'] === 'number' &&
        Number.isSafeInteger(conflicto['borrado']) &&
        conflicto['borrado'] >= 0
          ? conflicto['borrado']
          : null;
      if (
        status === 409 &&
        data.recurso.tipo === 'librillo' &&
        nuevoBorrado === null
      ) {
        this.edicionCambiada.set(true);
        data.capacidades?.cerrar();
        if (data.edition === 'R12' && data.contenido)
          await invalidarResumenR12(data.scope, data.contenido).catch(() => {});
      }
      response = {
        status,
        result:
          data.recurso.tipo === 'psico' ||
          conflicto?.['error'] === 'librillo_contenido_obsoleto'
            ? conflicto
            : nuevoBorrado === null
              ? null
              : { error: 'librillo_reiniciado', borrado: nuevoBorrado },
      };
    }
    this.enviar(data, 'reply', { id, ...response });
  }

  private enviar(data: InstanciaEstudio, type: string, payload = {}) {
    if (this.vigente(data))
      this.frame()?.nativeElement.contentWindow?.postMessage(
        {
          instance: data.instance,
          ...(data.v2 ? { versionMotor: 2 } : {}),
          type,
          ...payload,
        },
        '*',
      );
  }

  actualizarApariencia(): void {
    if (this.active && this.url())
      this.enviar(this.active, 'appearance', {
        apariencia: aparienciaEstudio(this.apariencia.preference()),
      });
  }

  reintentar() {
    if (
      this.active &&
      this.url() &&
      !this.edicionCambiada() &&
      !this.borradorReiniciado()
    )
      this.enviar(this.active, 'retry');
    else this.cargar();
  }

  desdeGestion() {
    return (
      this.tipo === 'psico' &&
      this.route.snapshot.queryParamMap.get('desde') === 'admin'
    );
  }

  etiquetaVolver() {
    if (this.tipo === 'psico') return 'Volver a gestión';
    if (this.desdeBiblioteca()) return 'Volver a Mis documentos';
    return 'Volver al tema';
  }

  get parametrosPdfOriginal() {
    const params = this.route.snapshot.queryParamMap;
    const doc = this.route.snapshot.paramMap.get('documentoId');
    if (!environment.librillosMenu || params.get('original') !== 'pdf' || !doc)
      return undefined;
    return {
      doc,
      tema: params.get('tema'),
      vista: this.activeR12() ? 'pdf' : 'librillo',
    };
  }

  abrirAlternativaPdf() {
    if (!this.alternativaPdf()) return;
    if (this.integrado) this.pdfClasico.emit();
    else {
      void this.router.navigate([RUTA_PREVIA_LIBRILLOS], {
        queryParams: {
          doc: this.route.snapshot.paramMap.get('documentoId'),
          tema: this.route.snapshot.queryParamMap.get('tema'),
          vista: 'pdf-clasico',
        },
        state: { misDocumentos: this.estadoDelVisor()?.misDocumentos },
      });
    }
  }

  async abrirPdfOriginal() {
    const queryParams = this.parametrosPdfOriginal;
    if (!queryParams || this.saliendo()) return;
    this.saliendo.set(true);
    try {
      await this.guardarAntesDeSalir();
      await this.router.navigate([RUTA_PREVIA_LIBRILLOS], {
        queryParams,
        state: { misDocumentos: this.estadoDelVisor()?.misDocumentos },
      });
    } finally {
      this.saliendo.set(false);
    }
  }

  async guardarAntesDeSalir() {
    const data = this.active;
    if (!data || data.preview || !this.url()) return;
    data.salida ??= new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        data.flush = undefined;
        resolve();
      };
      const timer = setTimeout(finish, 3000);
      data.flush = finish;
      this.enviar(data, 'flush');
    })
      .then(async () => {
        await Promise.allSettled([...data.escrituras]);
      })
      .finally(() => {
        data.salida = undefined;
      });
    await data.salida;
  }

  async volver() {
    if (this.saliendo()) return;
    this.saliendo.set(true);
    try {
      if (this.tipo === 'psico') {
        await this.router.navigateByUrl('/app/psicotecnicos/admin');
        return;
      }
      await this.guardarAntesDeSalir();
      const estado = this.estadoDelVisor();
      if (this.desdeBiblioteca()) {
        if (estado?.volverAMisDocumentos) {
          this.location.back();
          return;
        }
        if (estado?.misDocumentos?.url) {
          await this.router.navigateByUrl(estado.misDocumentos.url, {
            state: { misDocumentos: estado.misDocumentos },
          });
          return;
        }
      }
      const { ruta, parametros } = this.retornoLibrillo();
      const documentoId = this.route.snapshot.paramMap.get('documentoId');
      await this.router.navigate([ruta], {
        queryParams: parametros,
        state: {
          misDocumentos: estado?.misDocumentos,
          enfocarDocumentoBiblioteca: this.desdeBiblioteca()
            ? (usuarioIdDeSubject(documentoId) ?? undefined)
            : undefined,
        },
      });
    } finally {
      this.saliendo.set(false);
    }
  }

  private estadoDelVisor() {
    return this.location.getState() as RetornoBiblioteca | null;
  }

  desdeBiblioteca() {
    return this.tipo === 'librillo' && environment.librillosMenu;
  }

  private retornoLibrillo() {
    return retornoDeEdicionInteractiva(
      this.route.snapshot.queryParamMap,
      this.route.snapshot.paramMap.get('documentoId'),
      environment.librillosMenu,
    );
  }
}
