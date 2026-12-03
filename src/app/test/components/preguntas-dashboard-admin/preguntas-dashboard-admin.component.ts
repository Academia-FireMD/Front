import {
  Component,
  computed,
  ElementRef,
  inject,
  ViewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Store } from '@ngrx/store';
import { isEqual } from 'lodash';
import { firstValueFrom, tap } from 'rxjs';
import { PreguntasService } from '../../../services/preguntas.service';
import {
  filtroOrigenBanco,
  filtrosBanco,
  filtrosFechaCreacion,
  origenEntradaBanco,
} from '../../../shared/eliminacion-masiva-banco/filtros-banco';
import {
  BulkListAction,
  FilterConfig,
} from '../../../shared/generic-list/generic-list.component';
import { PaginationFilter } from '../../../shared/models/pagination.model';
import { Dificultad, Pregunta } from '../../../shared/models/pregunta.model';
import { Rol } from '../../../shared/models/user.model';
import { selectCurrentUser } from '../../../store/user/user.selectors';
import { SharedGridComponent } from '../../../shared/shared-grid/shared-grid.component';
import {
  getAlumnoDificultad,
  getStarsBasedOnDifficulty,
} from '../../../utils/utils';

@Component({
  selector: 'app-preguntas-dashboard-admin',
  templateUrl: './preguntas-dashboard-admin.component.html',
  styleUrl: './preguntas-dashboard-admin.component.scss',
})
export class PreguntasDashboardAdminComponent extends SharedGridComponent<Pregunta> {
  public Rol = Rol;
  preguntasService = inject(PreguntasService);
  public getAlumnoDificultad = getAlumnoDificultad;
  @ViewChild('fileInput') fileInput!: ElementRef;
  public uploadingFile = false;
  private fb = inject(FormBuilder);
  public mostrarFicherosDialog = false;
  public modoFicheros: 'importar' | 'exportar' = 'importar';
  public importForm = this.fb.group({
    temaId: [null as number | null, [Validators.required]],
    dificultad: [null as Dificultad | null, [Validators.required]],
  });
  public exportForm = this.fb.group({
    temaId: [null as number | null],
    dificultad: [null as Dificultad | null],
    formato: ['excel' as 'excel' | 'word', [Validators.required]],
  });
  public selectedFile: File | null = null;
  readonly expectedRole =
    this.route.snapshot.data['expectedRole'] === Rol.ADMIN
      ? Rol.ADMIN
      : Rol.ALUMNO;
  readonly actor = toSignal(inject(Store).select(selectCurrentUser), {
    initialValue: null,
  });
  readonly accionesMasivas: readonly BulkListAction[] = [
    {
      id: 'eliminar',
      label: 'Eliminar',
      icon: 'pi pi-trash',
      severity: 'danger',
    },
  ];
  solicitudCargada?: PaginationFilter;
  private filtrosAplicados?: Record<string, unknown>;
  private seleccionActiva = false;
  public exportando = false;
  readonly tamanosPagina = [10, 25, 50];
  readonly obtenerIdsEliminacion = (
    filtro: Pick<PaginationFilter, 'searchTerm' | 'where'>,
  ) => this.preguntasService.obtenerIdsEliminacionMasiva(filtro);
  readonly revisarEliminacion = (ids: number[], primeraEntrada = 0) =>
    this.preguntasService.revisarEliminacionMasiva(ids, primeraEntrada);
  readonly eliminarMasivamente = (ids: number[]) =>
    this.preguntasService.eliminarMasivamente(ids);
  readonly etiquetaSeleccion = (item: Pregunta) =>
    `Seleccionar ${item.identificador}`;

  recargarTrasEliminacionMasiva() {
    this.updatePaginationSafe({ skip: 0 });
  }

  // Configuración de filtros para el GenericListComponent
  public filters: FilterConfig[] = [
    {
      key: 'temas',
      label: 'Temas',
      type: 'tema-select',
      filterInterpolation: (value) => ({
        temaId: { in: value },
      }),
    },
    {
      key: 'dificultad',
      label: 'Dificultad',
      type: 'dificultad-dropdown',
      placeholder: 'Seleccionar dificultad',
      filterInterpolation: (value) => ({
        dificultad: { equals: value },
      }),
    },
    {
      key: 'relevancia',
      label: 'Oposición',
      type: 'oposicion-picker',
      placeholder: 'Seleccionar oposición',
      filterInterpolation: (value) => ({
        relevancia: value,
      }),
    },
    {
      key: 'generadoPorIA',
      label: 'Generación',
      type: 'dropdown',
      placeholder: 'Todas',
      options: [
        { label: 'Solo generadas por IA', value: true },
        { label: 'Solo creadas manualmente', value: false },
      ],
      filterInterpolation: (value) => ({
        generadoPorIA: value,
      }),
    },
    ...filtrosFechaCreacion,
    ...(this.expectedRole === Rol.ADMIN ? [filtroOrigenBanco] : []),
  ];

  constructor() {
    super();
    this.fetchItems$ = computed(() => {
      const pagination = this.pagination();
      const listado =
        this.expectedRole === Rol.ADMIN
          ? this.preguntasService.getPreguntas$(pagination)
          : this.preguntasService.getPreguntasAlumno$(pagination);
      return listado.pipe(
        tap((resultado) => {
          if (pagination === this.pagination()) {
            this.lastLoadedPagination = resultado;
            this.solicitudCargada = pagination;
          }
        }),
      );
    });
  }

  public onFiltersChanged(where?: Record<string, unknown>, restaurado = false) {
    this.filtrosAplicados = where;
    const actual = this.pagination();
    const siguiente = {
      ...actual,
      where: this.whereBanco(),
      skip: restaurado ? actual.skip : 0,
    };
    if (
      !isEqual(actual.where, siguiente.where) ||
      actual.skip !== siguiente.skip
    ) {
      this.pagination.set(siguiente);
    }
  }

  public cambiarModoEliminacion(activo: boolean) {
    this.seleccionActiva = activo;
    const where = this.whereBanco();
    if (!isEqual(this.pagination().where, where)) {
      this.updatePaginationSafe({ where, skip: 0 });
    }
  }

  private whereBanco() {
    return filtrosBanco(
      this.filtrosAplicados,
      this.expectedRole === Rol.ADMIN,
      this.seleccionActiva,
    );
  }

  readonly origenEntrada = origenEntradaBanco;

  public getStarsBasedOnDifficulty = getStarsBasedOnDifficulty;

  public navigateToDetailview = (id: number | 'new') => {
    if (this.expectedRole == 'ADMIN') {
      this.router.navigate(['/app/test/preguntas/' + id]);
    } else {
      this.router.navigate(['/app/test/alumno/preguntas/' + id]);
    }
  };

  public descargarPreguntasDeAlumnos() {
    firstValueFrom(
      this.preguntasService.getAllPreguntasCreadosPorAlumnos().pipe(
        tap((response: any) => {
          const link = document.createElement('a');
          const url = URL.createObjectURL(response);
          link.href = url;
          link.download = `preguntas_alumno_${+new Date()}.xlsx`;
          link.click();

          // Limpia el URL temporal
          URL.revokeObjectURL(url);
        }),
      ),
    );
  }

  public descargarPlantillaPreguntas() {
    firstValueFrom(
      this.preguntasService.descargarPlantillaImportacion().pipe(
        tap((blob: Blob) => {
          const link = document.createElement('a');
          const url = URL.createObjectURL(blob);
          link.href = url;
          link.download = `plantilla_preguntas.xlsx`;
          link.click();
          URL.revokeObjectURL(url);
        }),
      ),
    );
  }

  onFileChosen(event: Event) {
    const input = event.target as HTMLInputElement;
    this.selectedFile =
      input.files && input.files.length > 0 ? input.files[0] : null;
  }

  onPrimeFileSelect(event: any) {
    const files = event?.currentFiles ?? event?.files ?? [];
    this.selectedFile = files.length > 0 ? files[0] : null;
  }

  async importarPreguntas() {
    if (!this.selectedFile) {
      this.toast.error('Selecciona un archivo');
      return;
    }

    const formData = new FormData();
    formData.append('file', this.selectedFile, this.selectedFile.name);
    formData.append('temaId', String(this.importForm.value.temaId));
    formData.append(
      'dificultad',
      String(this.importForm.value.dificultad ?? 'PUBLICAS'),
    );

    this.uploadingFile = true;
    try {
      const response: any = await firstValueFrom(
        this.preguntasService.importarPreguntasExcel(formData),
      );
      this.toast.success(
        `Archivo importado: ${response.creadas ?? 0} creadas, ${
          response.actualizadas ?? 0
        } actualizadas, ${response.ignoradas ?? 0} ignoradas.`,
      );
      this.mostrarFicherosDialog = false;
      this.selectedFile = null;
      this.importForm.reset({ temaId: null, dificultad: null });
    } catch (error) {
    } finally {
      this.uploadingFile = false;
      this.refresh();
    }
  }

  abrirDialogoFicheros() {
    this.modoFicheros = 'importar';
    this.importForm.reset({ temaId: null, dificultad: null });
    this.exportForm.reset({ temaId: null, dificultad: null, formato: 'excel' });
    this.selectedFile = null;
    this.mostrarFicherosDialog = true;
  }

  cambiarModoFicheros(modo: 'importar' | 'exportar') {
    this.modoFicheros = modo;
    if (modo === 'importar') {
      this.importForm.reset({ temaId: null, dificultad: null });
      this.selectedFile = null;
    } else {
      this.exportForm.reset({
        temaId: null,
        dificultad: null,
        formato: 'excel',
      });
    }
  }

  async exportarPreguntas() {
    const { temaId, dificultad, formato } = this.exportForm.value;
    const temaIdsArray = temaId ? [temaId] : undefined;
    // Para exportar, usamos los mismos filtros que importar: tema y dificultad
    // El backend filtrará por temaId y dificultad directamente
    // Pasamos undefined para soloAlumnos para exportar todas las preguntas que coincidan con los filtros
    const soloAlumnosValue = undefined;

    this.exportando = true;
    try {
      const blob = await firstValueFrom(
        formato === 'excel'
          ? this.preguntasService.exportarPreguntasExcel(
              temaIdsArray,
              soloAlumnosValue,
            )
          : this.preguntasService.exportarPreguntasWord(
              temaIdsArray,
              soloAlumnosValue,
            ),
      );

      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;

      const fecha = new Date().toISOString().split('T')[0];
      const tipo =
        soloAlumnosValue === undefined
          ? 'todas'
          : soloAlumnosValue
            ? 'alumnos'
            : 'academia';
      const extension = formato === 'excel' ? 'xlsx' : 'docx';
      link.download = `preguntas_${tipo}_${fecha}.${extension}`;

      link.click();
      URL.revokeObjectURL(url);

      this.toast.success('Archivo exportado correctamente');
      this.mostrarFicherosDialog = false;
      this.exportForm.reset({
        temaId: null,
        dificultad: null,
        formato: 'excel',
      });
    } catch (error) {
    } finally {
      this.exportando = false;
    }
  }
}
