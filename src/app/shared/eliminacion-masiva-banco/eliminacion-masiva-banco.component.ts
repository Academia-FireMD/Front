import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  Output,
  signal,
  Signal,
  TemplateRef,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isEqual } from 'lodash';
import { ToastrService } from 'ngx-toastr';
import { firstValueFrom, Observable } from 'rxjs';
import {
  LIMITE_ELIMINACION_MASIVA,
  RevisionEliminacionMasiva,
} from '../models/eliminacion-masiva.model';
import { PrimengModule } from '../primeng.module';
import { PaginatedResult, PaginationFilter } from '../models/pagination.model';
import {
  ActorBanco,
  EntradaBanco,
  motivoNoEliminableBanco,
  puedeEliminarEnBanco,
} from './filtros-banco';

type FiltrosSeleccion = Pick<PaginationFilter, 'searchTerm' | 'where'>;
type FilaBanco = EntradaBanco & { id: number };

@Component({
  selector: 'app-eliminacion-masiva-banco',
  standalone: true,
  imports: [CommonModule, PrimengModule],
  templateUrl: './eliminacion-masiva-banco.component.html',
  styleUrl: './eliminacion-masiva-banco.component.scss',
})
export class EliminacionMasivaBancoComponent {
  @Input() set actor(actor: ActorBanco | null) {
    if (!this.mismoActor(actor)) {
      this.limpiar();
      this.mostrandoRevision = false;
    }
    this.actorActual = actor;
  }
  @Input() soloAcademia = false;
  @Input({ required: true }) banco!: 'preguntas' | 'flashcards';
  @Input({ required: true }) filtro!: Signal<PaginationFilter>;
  @Input() resultado?: PaginatedResult<FilaBanco>;
  @Input() solicitudCargada?: PaginationFilter;
  @Input({ required: true }) obtenerIds!: (
    filtro: FiltrosSeleccion,
  ) => Observable<{ ids: number[] }>;
  @Input({ required: true }) revisar!: (
    ids: number[],
    primeraEntrada?: number,
  ) => Observable<RevisionEliminacionMasiva>;
  @Input({ required: true }) borrar!: (
    ids: number[],
  ) => Observable<{ eliminadas: number }>;
  @Output() actualizarListado = new EventEmitter<void>();
  @Output() modoCambiado = new EventEmitter<boolean>();
  @ViewChild('resultados', { static: true }) resultados!: TemplateRef<unknown>;
  @ViewChild('listaRevision') listaRevision?: ElementRef<HTMLUListElement>;

  private readonly toast = inject(ToastrService);
  private readonly destroyRef = inject(DestroyRef);
  private actorActual: ActorBanco | null = null;
  private destruido = false;
  private filtroCompleto?: { filtro: FiltrosSeleccion; ids: number[] };
  idsRevisados: number[] = [];

  activo = false;
  private readonly seleccion = signal<readonly number[]>([]);
  readonly ids = this.seleccion.asReadonly();
  cargando = false;
  eliminando = false;
  mostrandoRevision = false;
  revision?: RevisionEliminacionMasiva;
  primeraEntrada = 0;
  readonly limite = LIMITE_ELIMINACION_MASIVA;

  constructor() {
    this.destroyRef.onDestroy(() => (this.destruido = true));
  }

  get ocupado() {
    return this.cargando || this.eliminando;
  }

  get bloqueado() {
    return this.ocupado || this.mostrandoRevision;
  }

  get habilitado() {
    return puedeEliminarEnBanco(this.actorActual, this.soloAcademia);
  }

  readonly motivoNoEliminable = (fila: EntradaBanco) =>
    motivoNoEliminableBanco(fila, this.actorActual, this.soloAcademia);

  get paginaVigente() {
    return !!this.resultado && this.solicitudCargada === this.filtro();
  }

  private get filasElegibles() {
    return this.paginaVigente
      ? (this.resultado?.data ?? []).filter(
          (fila) => !this.motivoNoEliminable(fila),
        )
      : [];
  }

  get total() {
    return this.paginaVigente ? (this.resultado?.pagination.count ?? 0) : 0;
  }

  get mostrarSeleccionResultados() {
    if (!this.activo || !this.habilitado || !this.paginaVigente) return false;
    const seleccion = new Set(this.ids());
    const elegibles = this.filasElegibles;
    const filas = this.resultado?.data.length ?? 0;
    return (
      elegibles.length > 0 &&
      elegibles.every(({ id }) => seleccion.has(id)) &&
      this.total > filas &&
      !(
        this.filtroCompleto &&
        isEqual(this.filtroCompleto.filtro, this.filtrosActuales()) &&
        this.filtroCompleto.ids.every((id) => seleccion.has(id))
      )
    );
  }

  nombre(cantidad: number) {
    if (cantidad !== 1) return this.banco;
    return this.banco === 'preguntas' ? 'pregunta' : 'flashcard';
  }

  cambiarModo(activo: boolean) {
    if (!this.habilitado || this.bloqueado || this.activo === activo) return;
    this.activo = activo;
    if (!activo) this.limpiar();
    this.modoCambiado.emit(this.activo);
  }

  cambiarSeleccion(ids: (number | string)[]) {
    if (!this.habilitado || !this.activo || this.bloqueado) return;
    if (!ids.length) {
      this.limpiar();
      return;
    }
    if (!this.paginaVigente) return;
    const elegibles = new Set(this.filasElegibles.map(({ id }) => id));
    const fueraDePagina = new Set(this.ids());
    for (const { id } of this.resultado?.data ?? []) fueraDePagina.delete(id);
    this.registrarSeleccion(
      ids.filter(
        (id): id is number =>
          typeof id === 'number' &&
          (elegibles.has(id) || fueraDePagina.has(id)),
      ),
    );
  }

  limpiar() {
    this.registrarSeleccion([]);
    this.filtroCompleto = undefined;
  }

  async seleccionarResultados() {
    if (
      this.bloqueado ||
      !this.mostrarSeleccionResultados ||
      this.total > this.limite
    )
      return;
    const pagina = this.filtro();
    const filtro = this.filtrosActuales();
    const actor = this.actorActual;
    this.cargando = true;
    try {
      const { ids } = await this.respuesta(this.obtenerIds(filtro));
      if (pagina === this.filtro() && this.mismoActor(actor)) {
        const bloqueados = new Set(
          this.resultado?.data
            .filter(this.motivoNoEliminable)
            .map(({ id }) => id),
        );
        const permitidos = ids.filter((id) => !bloqueados.has(id));
        if (this.registrarSeleccion([...this.ids(), ...permitidos])) {
          this.filtroCompleto = { filtro, ids: permitidos };
        }
      }
    } catch {
      if (
        !this.destruido &&
        pagina === this.filtro() &&
        this.mismoActor(actor)
      ) {
        this.toast.error('No se pudieron seleccionar los resultados.');
      }
    } finally {
      this.cargando = false;
    }
  }

  async abrirRevision() {
    if (
      !this.habilitado ||
      !this.activo ||
      this.bloqueado ||
      !this.ids().length
    )
      return;
    await this.cargarRevision([...this.ids()]);
  }

  async abrirRevisionIndividual(fila: FilaBanco) {
    if (this.activo || this.bloqueado || this.motivoNoEliminable(fila)) return;
    await this.cargarRevision([fila.id]);
  }

  private async cargarRevision(ids: number[]) {
    const actor = this.actorActual;
    this.cargando = true;
    try {
      const revision = await this.obtenerRevision(ids);
      if (!this.mismoActor(actor)) return;
      this.revision = revision;
      this.idsRevisados = ids;
      this.primeraEntrada = 0;
      this.mostrandoRevision = true;
    } catch (error) {
      if (!this.destruido && this.mismoActor(actor)) {
        this.notificarError(error, 'No se pudo revisar la selección.');
      }
    } finally {
      this.cargando = false;
    }
  }

  async cambiarPaginaRevision(primeraEntrada: number) {
    if (
      !this.mostrandoRevision ||
      this.ocupado ||
      primeraEntrada === this.primeraEntrada
    )
      return;
    const actor = this.actorActual;
    this.cargando = true;
    try {
      const revision = await this.obtenerRevision(
        this.idsRevisados,
        primeraEntrada,
      );
      if (this.mostrandoRevision && this.mismoActor(actor)) {
        this.revision = revision;
        this.primeraEntrada = primeraEntrada;
        if (this.listaRevision) this.listaRevision.nativeElement.scrollTop = 0;
      }
    } catch (error) {
      if (!this.destruido && this.mostrandoRevision && this.mismoActor(actor)) {
        this.notificarError(
          error,
          'No se pudo cargar esta página de la selección.',
        );
      }
    } finally {
      this.cargando = false;
    }
  }

  private async obtenerRevision(ids: number[], primeraEntrada?: number) {
    const revision = await this.respuesta(
      primeraEntrada === undefined
        ? this.revisar(ids)
        : this.revisar(ids, primeraEntrada),
    );
    if (
      !Number.isSafeInteger(revision.respuestasVinculadas) ||
      revision.respuestasVinculadas < 0
    ) {
      throw new Error('Revisión sin un total válido de respuestas vinculadas');
    }
    return revision;
  }

  async confirmarEliminacion() {
    if (
      !this.habilitado ||
      !this.mostrandoRevision ||
      this.ocupado ||
      !this.idsRevisados.length
    )
      return;
    const actor = this.actorActual;
    this.eliminando = true;
    try {
      const { eliminadas } = await this.respuesta(
        this.borrar(this.idsRevisados),
      );
      if (!this.mismoActor(actor)) return;
      this.mostrandoRevision = false;
      this.limpiar();
      this.actualizarListado.emit();
      this.toast.success(
        `Se ${eliminadas === 1 ? 'eliminó' : 'eliminaron'} ${eliminadas} ${this.nombre(eliminadas)}.`,
      );
    } catch (error) {
      if (!this.destruido && this.mismoActor(actor)) {
        this.notificarError(error, 'No se pudo eliminar la selección.');
      }
    } finally {
      this.eliminando = false;
    }
  }

  private registrarSeleccion(ids: number[]) {
    const seleccion = [...new Set(ids)];
    if (seleccion.length > this.limite) {
      this.toast.warning(
        'Puedes seleccionar hasta 5.000 entradas por operación.',
      );
      return false;
    }
    this.seleccion.set(seleccion);
    return true;
  }

  private filtrosActuales(): FiltrosSeleccion {
    const { searchTerm, where } = this.filtro();
    return { searchTerm, where };
  }

  private mismoActor(actor: ActorBanco | null) {
    return (
      this.actorActual?.id === actor?.id && this.actorActual?.rol === actor?.rol
    );
  }

  private respuesta<T>(peticion: Observable<T>) {
    return firstValueFrom(peticion.pipe(takeUntilDestroyed(this.destroyRef)));
  }

  private notificarError(error: unknown, mensaje: string) {
    if (
      typeof error === 'object' &&
      error &&
      'status' in error &&
      error.status === 409
    ) {
      this.mostrandoRevision = false;
      this.limpiar();
      this.actualizarListado.emit();
      this.toast.warning(
        'La selección ha cambiado. Vuelve a marcar las entradas.',
      );
      return;
    }
    this.toast.error(mensaje);
  }
}
