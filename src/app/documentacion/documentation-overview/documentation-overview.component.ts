import {
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { isEqual } from 'lodash';
import { Debounce } from 'lodash-decorators';
import { ToastrService } from 'ngx-toastr';
import { ConfirmationService } from 'primeng/api';
import { combineLatest, filter, firstValueFrom, switchMap, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AppConfigService } from '../../services/app-config.service';
import { buildDocumentDownloadFileName } from '../../shared/utils/document-download-file-name';
import {
  FilterConfig,
  GenericListMode,
} from '../../shared/generic-list/generic-list.component';
import {
  Documento,
  ModuloTemario,
} from '../../shared/models/documentacion.model';
import { ModuloApp } from '../../shared/models/modulo-app.enum';
import { PaginationFilter } from '../../shared/models/pagination.model';
import { SharedGridComponent } from '../../shared/shared-grid/shared-grid.component';
import {
  filtrosDocumentacion,
  paginacionDocumentacion,
  parametrosListaDocumentacion,
} from '../documentation-list-state';
import { DocumentosService } from '../services/documentacion.service';

@Component({
  selector: 'app-documentation-overview',
  templateUrl: './documentation-overview.component.html',
  styleUrl: './documentation-overview.component.scss',
})
export class DocumentationOverviewComponent
  extends SharedGridComponent<Documento>
  implements OnInit
{
  @Input() mode: GenericListMode = 'overview';
  @Input() selectedDocumentIds: number[] = [];
  @Output() selectionChange = new EventEmitter<number[]>();

  public expectedRole: 'ADMIN' | 'ALUMNO' = 'ALUMNO';
  activatedRoute = inject(ActivatedRoute);
  service = inject(DocumentosService);
  confirmationService = inject(ConfirmationService);
  private notificationService = inject(ToastrService);

  // Para vista de alumno (acordeón)
  public documentTree: ModuloTemario[] = [];
  public loadingTree = false;
  public moduloAbierto: number | null = null;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly appConfig = inject(AppConfigService);
  readonly librillosActivos = computed(() =>
    this.appConfig.isModuloHabilitado(ModuloApp.LIBRILLOS),
  );
  readonly librilloTemarioActivo = computed(
    () => environment.librillosMenu && this.librillosActivos(),
  );

  public uploadingFile = false;
  public mostrarSubirFichero = false;
  public uploadedFiles: File[] = [];
  public errorSubida = '';
  private fb = inject(FormBuilder);
  public uploadingFileFormGroup = this.fb.group({
    identificador: [''],
    descripcion: [''],
    temaId: [null as number | null],
    isLocked: [false],
    requireWatermark: [false],
  });

  public mostrarEditarDocumento = false;
  public documentoEditando: Documento | null = null;
  puedeEditarReferencias(documento: Documento) {
    return (
      this.librilloTemarioActivo() &&
      this.appConfig.isModuloHabilitado(ModuloApp.LIBRILLO_PDF_INTERACTIVO) &&
      !!documento.temaId &&
      /\.pdf(?:$|[?#])/i.test(documento.fileName || documento.url)
    );
  }
  puedeEditarR12(documento: Documento) {
    return (
      this.appConfig.isModuloHabilitado(ModuloApp.DOCUMENTACION) &&
      documento.librillo?.edicion === 'R12'
    );
  }
  public editarDocumentoForm = this.fb.group({
    identificador: ['', Validators.required],
    descripcion: [''],
    temaId: [null as number | null],
    isLocked: [false],
    requireWatermark: [false],
  });

  // Configuración de filtros para el GenericListComponent
  public filters: FilterConfig[] = [
    {
      key: 'createdAt',
      specialCaseKey: 'rangeDate',
      label: 'Rango de fechas',
      type: 'calendar',
      placeholder: 'Seleccionar rango de fechas',
      dateConfig: {
        selectionMode: 'range',
      },
    },
    {
      key: 'temaId',
      label: 'Temas',
      type: 'tema-select',
      filterInterpolation: (value: number[]) =>
        value.length ? { temaId: { in: value } } : {},
    },
    {
      key: 'isLocked',
      label: 'Solo documentos premium',
      type: 'toggle',
      filterInterpolation: (value: boolean) =>
        value === true ? { isLocked: true } : {},
    },
    {
      key: 'requireWatermark',
      label: 'Solo documentos con marca de agua',
      type: 'toggle',
      filterInterpolation: (value: boolean) =>
        value === true ? { requireWatermark: true } : {},
    },
  ];

  get listaAdmin() {
    return this.mode === 'overview' && this.expectedRole === 'ADMIN';
  }

  parametrosLista() {
    return {
      ...parametrosListaDocumentacion(
        this.activatedRoute.snapshot.queryParamMap,
      ),
      skip: this.pagination().skip,
      take: this.pagination().take,
      searchTerm: this.pagination().searchTerm,
    };
  }

  constructor() {
    super();
    this.fetchItems$ = computed(() => {
      return this.getDocumentacion({ ...this.pagination() }).pipe(
        tap((entry) => (this.lastLoadedPagination = entry)),
      );
    });
  }

  override ngOnInit() {
    if (
      this.mode === 'overview' &&
      this.activatedRoute.snapshot?.data?.['expectedRole'] === 'ADMIN'
    ) {
      this.expectedRole = 'ADMIN';
      this.activatedRoute.queryParamMap
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((params) => {
          const siguiente = paginacionDocumentacion(params);
          if (!isEqual(this.pagination(), siguiente))
            this.pagination.set(siguiente);
        });
      return;
    }
    super.ngOnInit();

    // Si mode es 'overview' y viene de la ruta, detectar rol
    if (this.mode === 'overview') {
      this.activatedRoute.data.subscribe((data) => {
        const { expectedRole } = data;
        this.expectedRole = expectedRole;

        if (this.expectedRole === 'ALUMNO') {
          this.loadDocumentTree();
        }
      });
    }
  }

  // Métodos para modo selección
  isItemSelected(documento: Documento): boolean {
    return this.selectedDocumentIds.includes(documento.id);
  }

  toggleItemSelection(documento: Documento): void {
    const index = this.selectedDocumentIds.indexOf(documento.id);
    if (index > -1) {
      this.selectedDocumentIds = this.selectedDocumentIds.filter(
        (id) => id !== documento.id,
      );
    } else {
      this.selectedDocumentIds = [...this.selectedDocumentIds, documento.id];
    }
    this.selectionChange.emit(this.selectedDocumentIds);
  }

  isAllSelected(): boolean {
    const currentPageDocs = this.lastLoadedPagination?.data || [];
    return (
      currentPageDocs.length > 0 &&
      currentPageDocs.every((doc: Documento) =>
        this.selectedDocumentIds.includes(doc.id),
      )
    );
  }

  toggleSelectAll(): void {
    const currentPageDocs = this.lastLoadedPagination?.data || [];
    if (this.isAllSelected()) {
      // Deseleccionar todos los de la página actual
      this.selectedDocumentIds = this.selectedDocumentIds.filter(
        (id) => !currentPageDocs.some((doc: Documento) => doc.id === id),
      );
    } else {
      // Seleccionar todos los de la página actual
      const newIds = currentPageDocs.map((doc: Documento) => doc.id);
      this.selectedDocumentIds = [
        ...new Set([...this.selectedDocumentIds, ...newIds]),
      ];
    }
    this.selectionChange.emit(this.selectedDocumentIds);
  }

  handleItemClick(documento: Documento): void {
    if (this.mode === 'selection') {
      this.toggleItemSelection(documento);
    } else {
      // Modo overview: abrir editar documento
      this.abrirEditarDocumento(documento);
    }
  }

  getDocumentId = (documento: Documento): number => documento.id;

  onSelectionChange(selectedIds: (string | number)[]): void {
    this.selectedDocumentIds = selectedIds as number[];
    this.selectionChange.emit(this.selectedDocumentIds);
  }

  private getDocumentacion(pagination: PaginationFilter) {
    if (this.listaAdmin)
      return this.service.getDocumentosAdministracion$(pagination);
    return combineLatest([
      this.activatedRoute.data,
      this.activatedRoute.queryParams,
    ]).pipe(
      filter((e) => !!e),
      switchMap((e) => {
        const [data, queryParams] = e;
        const { expectedRole, type } = data;
        this.expectedRole = expectedRole;
        return this.service.getDocumentosPublicos$(pagination);
      }),
    );
  }

  @Debounce(200)
  override valueChanged(event: Event) {
    this.updatePaginationSafe({
      searchTerm: (event.target as HTMLInputElement).value,
      ...(this.listaAdmin ? { skip: 0 } : {}),
    });
  }

  public onFiltersChanged(where: PaginationFilter['where']) {
    if (this.listaAdmin) {
      const filtros = filtrosDocumentacion(where);
      const siguiente = paginacionDocumentacion(
        convertToParamMap({ ...this.parametrosLista(), ...filtros, skip: '0' }),
      );
      this.pagination.set(siguiente);
      void this.router.navigate([], {
        relativeTo: this.activatedRoute,
        queryParams: { ...filtros, skip: 0 },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      return;
    }
    // Actualizar la paginación con los nuevos filtros usando el método seguro
    this.updatePaginationSafe({
      where: where,
      skip: 0, // Resetear a la primera página cuando cambian los filtros
    });
  }

  seleccionarArchivos(archivos: File[]) {
    this.uploadedFiles = archivos;
    this.errorSubida = '';
    const identificador = this.uploadingFileFormGroup.controls.identificador;
    if (!identificador.dirty || !identificador.value?.trim()) {
      const nombre = archivos[0]?.name.trim() ?? '';
      identificador.setValue(nombre.replace(/\.[^.]+$/, '').trim() || nombre);
    }
  }

  async subirDocumento() {
    const selectedFile = this.uploadedFiles[0];
    if (!selectedFile) {
      this.toast.error('Por favor, selecciona un archivo primero.');
      return;
    }

    const { temaId, identificador, descripcion, isLocked, requireWatermark } =
      this.uploadingFileFormGroup.getRawValue();
    const identificadorSinTema = identificador?.trim() ?? '';
    if (temaId == null && !identificadorSinTema) {
      this.errorSubida = 'Indica un identificador para el documento sin tema.';
      return;
    }
    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('descripcion', descripcion ?? '');
    formData.append('esPublico', 'true');
    formData.append('isLocked', String(isLocked ?? false));
    formData.append('requireWatermark', String(requireWatermark ?? false));
    if (temaId != null) {
      formData.append('temaId', String(temaId));
    } else {
      formData.append('identificador', identificadorSinTema);
    }

    this.errorSubida = '';
    this.uploadingFile = true;
    try {
      await firstValueFrom(this.service.uploadDocumento$(formData));
      this.toast.success('Documento subido');
      this.uploadingFileFormGroup.reset();
      this.mostrarSubirFichero = false;
      this.uploadedFiles = [];
      this.refresh();
    } catch (error) {
      this.errorSubida =
        error instanceof Error
          ? error.message
          : 'No se pudo subir el documento.';
    } finally {
      this.uploadingFile = false;
    }
  }

  abrirEditarDocumento(document: Documento) {
    this.documentoEditando = document;
    this.mostrarEditarDocumento = true;
    this.documentoEditando = document;
    this.editarDocumentoForm.patchValue({
      identificador: document.identificador,
      descripcion: document.descripcion ?? '',
      temaId: document.temaId ?? null,
      isLocked: (document as any).isLocked ?? false,
      requireWatermark: (document as any).requireWatermark ?? false,
    });
  }

  async guardarCambiosDocumento() {
    if (!this.documentoEditando) return;

    const id = this.documentoEditando.id;
    const identificador = this.editarDocumentoForm.value.identificador ?? '';
    const descripcion = this.editarDocumentoForm.value.descripcion ?? '';
    const temaId = this.editarDocumentoForm.value.temaId ?? null;
    const isLocked = this.editarDocumentoForm.value.isLocked ?? false;
    const requireWatermark =
      this.editarDocumentoForm.value.requireWatermark ?? false;

    try {
      await firstValueFrom(
        this.service.updateDocumento$({
          id,
          identificador,
          descripcion,
          temaId,
          isLocked,
          requireWatermark,
        }),
      );
      this.toast.success('Documento actualizado correctamente');
      this.mostrarEditarDocumento = false;
      this.documentoEditando = null;
      this.refresh();
    } catch (error) {}
  }

  confirmarPublicacion(document: Documento) {
    this.confirmationService.confirm({
      message: `¿Publicar el documento "${document.identificador}"? Pasará a estar visible para los alumnos de su comunidad (según la relevancia de su módulo). Podrás despublicarlo cuando quieras.`,
      header: 'Confirmar publicación',
      icon: 'pi pi-cloud-upload',
      accept: () => {
        this.publicarDocumento(document);
      },
    });
  }

  async publicarDocumento(document: Documento) {
    try {
      await firstValueFrom(this.service.publicarDocumento$(document.id));
      this.toast.success('Documento publicado correctamente');
      document.isPublicado = true;
      this.refresh();
    } catch (error) {
      this.toast.error('No se pudo publicar el documento');
    }
  }

  confirmarDespublicacion(document: Documento) {
    this.confirmationService.confirm({
      message: `¿Despublicar el documento "${document.identificador}"? Dejará de estar visible para los alumnos. Podrás volver a publicarlo cuando quieras.`,
      header: 'Confirmar despublicación',
      icon: 'pi pi-eye-slash',
      accept: () => {
        this.despublicarDocumento(document);
      },
    });
  }

  async despublicarDocumento(document: Documento) {
    try {
      const res = await firstValueFrom(
        this.service.despublicarDocumento$(document.id),
      );
      document.isPublicado = res.isPublicado;
      if (res.isPublicado) {
        // Se quitó del cubo público, pero el doc sigue cubierto por otra
        // audiencia/release activa → el alumno lo sigue viendo. No mentir con
        // un success.
        this.toast.warning(
          'Se quitó de la publicación general, pero sigue visible para los alumnos porque está incluido en otra audiencia/release activa.',
          'Sigue visible',
        );
      } else {
        this.toast.success('Documento despublicado correctamente');
      }
      this.refresh();
    } catch (error) {
      this.toast.error('No se pudo despublicar el documento');
    }
  }

  confirmarEliminacion(document: Documento) {
    this.confirmationService.confirm({
      message: `¿Estás seguro de que quieres eliminar el documento "${document.identificador}"?`,
      header: 'Confirmar eliminación',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        this.eliminarDocumento(document.id);
      },
    });
  }

  eliminarDocumento(id: number) {
    this.service.eliminarDocumento$(id).subscribe({
      next: () => {
        this.toast.success('Documento eliminado correctamente');
        this.refresh();
      },
      error: (error) => {},
    });
  }

  async descargarDocumento(
    documentoId: number,
    identificador: string,
    fileName?: string | null,
  ) {
    try {
      this.notificationService.info('Descargando documento...');

      // Usar el servicio para descargar a través del backend
      this.service.descargarDocumento$(documentoId).subscribe({
        next: (blob) => {
          const blobUrl = window.URL.createObjectURL(blob);

          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = buildDocumentDownloadFileName(
            identificador,
            fileName,
          );

          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);

          window.URL.revokeObjectURL(blobUrl);

          this.notificationService.success(
            'Documento descargado correctamente',
          );
        },
        error: (error) => {
          console.error('Error al descargar el documento:', error);
          this.notificationService.error('Error al descargar el documento');
        },
      });
    } catch (error) {
      console.error('Error al descargar el documento:', error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Error al descargar el documento';
      this.notificationService.error(errorMessage);
    }
  }

  // Métodos para vista de alumno
  loadDocumentTree() {
    this.loadingTree = true;
    this.service.getDocumentTree$().subscribe({
      next: (tree) => {
        this.documentTree = tree;
        this.loadingTree = false;
        this.restaurarTema(tree);
      },
      error: (err) => {
        console.error('Error al cargar árbol de documentos:', err);
        this.loadingTree = false;
      },
    });
  }

  private restaurarTema(tree: ModuloTemario[]) {
    const params = this.activatedRoute.snapshot?.queryParamMap;
    if (!params) return;
    const temaId = Number(params.get('tema'));
    const docId = Number(params.get('doc'));
    const modulo = tree.findIndex((m) =>
      m.temas.some((t) =>
        temaId ? t.id === temaId : t.documentos.some((d) => d.id === docId),
      ),
    );
    if (modulo < 0) return;
    this.moduloAbierto = modulo;
    if (!docId) return;
    afterNextRender(
      () => {
        // El acordeón aplica la apertura y su animación después del primer render.
        let fotograma = 0;
        const hasta = performance.now() + 1000;
        const destruir = this.destroyRef.onDestroy(() =>
          cancelAnimationFrame(fotograma),
        );
        const enfocar = () => {
          const link = document.getElementById(`librillo-doc-${docId}`);
          const destino =
            link ?? document.getElementById(`temario-tema-${temaId}`);
          if (destino?.getClientRects().length) {
            destino.focus({ preventScroll: true });
            if (document.activeElement === destino) {
              destino.scrollIntoView({ block: 'nearest' });
              destruir();
              return;
            }
          }
          if (performance.now() < hasta)
            fotograma = requestAnimationFrame(enfocar);
          else destruir();
        };
        fotograma = requestAnimationFrame(enfocar);
      },
      { injector: this.injector },
    );
  }
}
