import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  computed,
  ElementRef,
  EventEmitter,
  Input,
  inject,
  DestroyRef,
  OnDestroy,
  OnInit,
  Output,
  Signal,
  TemplateRef,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { isEqual } from 'lodash';
import {
  asapScheduler,
  defer,
  distinctUntilChanged,
  map,
  Observable,
  observeOn,
  tap,
} from 'rxjs';
import { PaginatedResult, PaginationFilter } from '../models/pagination.model';
import { Rol } from '../models/user.model';
import { PrimengModule } from '../primeng.module';
import { SharedGridComponent } from '../shared-grid/shared-grid.component';
import { SharedModule } from '../shared.module';

export interface FilterOption {
  label: string;
  value: any;
}

export interface FilterConfig {
  key: string;
  label: string;
  specialCaseKey?: 'rangeDate';
  type:
    | 'dropdown'
    | 'calendar'
    | 'date'
    | 'text'
    | 'tema-select'
    | 'dificultad-dropdown'
    | 'oposicion-picker'
    | 'comunidad-dropdown'
    | 'toggle';
  options?: FilterOption[];
  placeholder?: string;
  hideInSelection?: boolean;
  defaultValue?: any;
  dateConfig?: {
    selectionMode: 'single' | 'multiple' | 'range';
  };
  filterInterpolation?: (value: any) => any;
  // Propiedades específicas para dificultad-dropdown
  isFlashcards?: boolean;
  isDoingTest?: boolean;
}

export type GenericListMode = 'overview' | 'selection';

export interface BulkListAction {
  id: string;
  label: string;
  icon?: string;
  severity?: 'danger';
  // El consumidor puede validar también los IDs de otras páginas.
  canRun?: (selectedIds: readonly (string | number)[]) => boolean;
}

@Component({
  selector: 'app-generic-list',
  standalone: true,
  imports: [CommonModule, FormsModule, PrimengModule, SharedModule],
  host: { '[class.bulk-selection-host]': 'isBulkSelection' },
  template: `
    @let loadedPage = internalFetch$() | async;
    <div
      class="shared-grid grid"
      [class.bulk-selection-active]="isBulkSelection"
      [class.bulk-selection-ready]="hasBulkActions"
    >
      <!-- Top Action Bar -->
      <div class="col-12">
        <div
          class="top-action-bar"
          [class.mobile-stack-actions]="stackActionsOnMobile"
          [class.selection-mode]="mode === 'selection'"
        >
          <!-- Left Actions - Siempre visible -->
          <div
            class="left-actions"
            [class.with-bulk-activator]="hasBulkActions"
          >
            <button
              *ngIf="hasBulkActions"
              #bulkActivator
              pButton
              type="button"
              class="p-button-icon-only bulk-activator"
              [class.p-button-outlined]="!isBulkSelection"
              icon="pi pi-check-square"
              [attr.aria-label]="
                isBulkSelection ? 'Salir de selección' : 'Seleccionar'
              "
              [pTooltip]="
                isBulkSelection ? 'Salir de selección' : 'Seleccionar'
              "
              [attr.aria-pressed]="isBulkSelection"
              [disabled]="bulkBusy"
              (click)="toggleBulkSelection()"
            ></button>
            <div class="search-content">
              <ng-content select="[left-actions]"></ng-content>
            </div>
          </div>
          <div
            *ngIf="mode === 'selection' && !isBulkSelection && !singleSelection"
            class="select-page-control flex align-items-center gap-2"
          >
            <p-checkbox
              [binary]="true"
              ariaLabel="Seleccionar todos los elementos de esta página"
              [ngModel]="isAllSelected()"
              [disabled]="
                selectionDisabled || !(lastLoadedPagination?.data ?? []).length
              "
              (ngModelChange)="toggleSelectAll()"
              styleClass="select-all-checkbox"
            />
            <span class="text-sm">Seleccionar página</span>
          </div>
          <!-- Right Actions - Siempre visible -->
          <div class="right-actions">
            <ng-content select="[right-actions]"></ng-content>
          </div>

          <!-- Botón de filtros - Siempre visible si hay filtros -->
          <div *ngIf="filters?.length || hasBulkActions" class="filter-actions">
            <div *ngIf="filters?.length" class="filter-button-wrapper">
              <p-button
                icon="pi pi-filter"
                styleClass="p-button-outlined"
                ariaLabel="Filtros"
                [tooltipPosition]="'left'"
                pTooltip="Filtros"
                (click)="showFiltersDialog = true"
              ></p-button>
              <p-badge
                *ngIf="getActiveFiltersCount() > 0"
                [value]="getActiveFiltersCount()"
                severity="primary"
                class="filter-count-badge"
              ></p-badge>
            </div>
            <ng-content select="[filter-actions]"></ng-content>
          </div>
        </div>
      </div>

      <div *ngIf="isBulkSelection" class="col-12 bulk-page">
        <div class="bulk-page-header">
          <label class="bulk-page-label">
            <span class="bulk-checkbox">
              <input
                #pageCheckbox
                type="checkbox"
                aria-label="Seleccionar página"
                [defaultChecked]="isAllSelected()"
                [checked]="isAllSelected()"
                [indeterminate]="isPagePartiallySelected"
                [attr.aria-checked]="isPagePartiallySelected ? 'mixed' : null"
                [disabled]="!canSelectPage"
                (change)="changePageCheckbox(pageCheckbox)"
              />
              <span aria-hidden="true"></span>
            </span>
            Seleccionar página
          </label>
          <span class="bulk-page-count">
            <ng-content select="[bulk-selection-scope]"></ng-content>
            {{ eligiblePageItems.length }} disponibles en esta página
          </span>
        </div>
        <ng-content select="[bulk-selection-extra]"></ng-content>
      </div>

      <!-- List Content -->
      <div
        class="col-12 list-generic"
        [attr.aria-busy]="isBulkSelection && !hasCurrentPage ? 'true' : null"
      >
        <ng-content select="[list-notice]"></ng-content>
        <p-dataView #dv [value]="loadedPage?.data ?? []">
          <ng-template pTemplate="list" let-data>
            <div class="grid grid-nogutter">
              <div
                class="col-12 item-container"
                [ngClass]="{
                  pointer: displayMode === 'overview' && interactiveRows,
                  'selection-mode': displayMode === 'selection',
                  'auto-item-height': autoItemHeight,
                }"
                [class.bulk-row-selected]="
                  isBulkSelection && isItemSelected(item)
                "
                [class.bulk-row-selectable]="
                  isBulkSelection && canToggleBulkItem(item)
                "
                *ngFor="let item of data"
                [attr.role]="
                  displayMode === 'overview' && interactiveRows
                    ? 'button'
                    : null
                "
                [attr.tabindex]="
                  displayMode === 'overview' && interactiveRows ? 0 : null
                "
                (click)="handleItemClick(item, $event)"
                (keydown)="handleItemKeydown(item, $event)"
              >
                <label
                  *ngIf="isBulkSelection; else legacyCheckbox"
                  class="bulk-checkbox"
                  data-prevent-item-click
                >
                  <input
                    #rowCheckbox
                    type="checkbox"
                    [attr.aria-label]="getSelectionLabel(item)"
                    [attr.aria-description]="
                      getSelectionBlockReason(item) ?? null
                    "
                    [defaultChecked]="isItemSelected(item)"
                    [checked]="isItemSelected(item)"
                    [disabled]="!canToggleBulkItem(item)"
                    (change)="changeItemCheckbox(rowCheckbox, item)"
                    (keydown.enter)="selectWithEnter($event, item)"
                  />
                  <span aria-hidden="true"></span>
                </label>
                <ng-template #legacyCheckbox>
                  <div
                    *ngIf="mode === 'selection'"
                    class="selection-checkbox-container"
                  >
                    <p-checkbox
                      [binary]="true"
                      [ariaLabel]="getSelectionLabel(item)"
                      [ngModel]="isItemSelected(item)"
                      [disabled]="selectionDisabled"
                      (ngModelChange)="toggleItemSelection(item)"
                      (click)="$event.stopPropagation()"
                      styleClass="item-selection-checkbox"
                    />
                  </div>
                </ng-template>

                <div
                  class="item-content"
                  [ngClass]="{ 'with-checkbox': displayMode === 'selection' }"
                >
                  <ng-container
                    [ngTemplateOutlet]="itemTemplate"
                    [ngTemplateOutletContext]="{
                      $implicit: item,
                      mode: displayMode,
                      isSelected: isItemSelected(item),
                    }"
                  >
                  </ng-container>
                  <span
                    *ngIf="
                      isBulkSelection && getSelectionBlockReason(item) as reason
                    "
                    class="bulk-row-reason"
                  >
                    <i class="pi pi-lock" aria-hidden="true"></i> {{ reason }}
                  </span>
                </div>
              </div>
            </div>
          </ng-template>
          <ng-template pTemplate="empty">
            <ng-content select="[empty-template]"></ng-content>
          </ng-template>
        </p-dataView>
      </div>

      <!-- Pagination -->
      <div
        class="col-12"
        *ngIf="showPagination && (!restoreListState || lastLoadedPagination)"
      >
        <div class="card flex justify-content-end">
          <p-paginator
            (onPageChange)="onPageChange($event)"
            [first]="pagination().skip"
            [rows]="pagination().take"
            [rowsPerPageOptions]="rowsPerPageOptions"
            [totalRecords]="
              lastLoadedPagination?.pagination?.count ??
              (restoreListState ? 0 : 10)
            "
            [showPageLinks]="true"
          >
          </p-paginator>
        </div>
      </div>
      <div
        *ngIf="isBulkSelection && selectionIds.length"
        class="col-12 bulk-dock"
      >
        <div
          class="bulk-action-bar"
          role="group"
          aria-label="Acciones de la selección"
          [attr.aria-busy]="bulkBusy"
        >
          <div class="bulk-summary" role="status">
            <strong>
              {{ selectionIds.length }}
              {{ selectionIds.length === 1 ? 'seleccionada' : 'seleccionadas' }}
            </strong>
            <span *ngIf="hasCurrentPage">
              {{ selectedInPage }} en esta página<ng-container
                *ngIf="selectionIds.length > selectedInPage"
              >
                · {{ selectionIds.length - selectedInPage }} en otras
                vistas</ng-container
              >
            </span>
          </div>
          <div class="bulk-buttons">
            <button
              type="button"
              [disabled]="bulkBusy"
              (click)="clearBulkSelection()"
            >
              Desmarcar
            </button>
            <button
              *ngFor="let action of bulkActions"
              type="button"
              [class.bulk-danger]="action.severity === 'danger'"
              [disabled]="!canRunBulkAction(action)"
              (click)="runBulkAction(action)"
            >
              <i
                *ngIf="action.icon"
                [class]="action.icon"
                aria-hidden="true"
              ></i>
              {{ action.label }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Diálogo de filtros - Siempre disponible si hay filtros -->
    <p-dialog
      *ngIf="filters && filters.length > 0"
      header="Filtros"
      [(visible)]="showFiltersDialog"
      [modal]="true"
      [breakpoints]="{ '960px': '75vw', '640px': '90vw' }"
      [style]="{ width: '90%', maxWidth: '500px' }"
      [draggable]="false"
      [resizable]="false"
    >
      <div
        class="flex flex-column gap-3"
        [class.compact-filters]="stackActionsOnMobile"
      >
        <div *ngFor="let filter of visibleFilters" class="field">
          <label
            class="block text-sm font-medium mb-2"
            [attr.for]="'filtro-' + filter.key"
            >{{ filter.label }}</label
          >

          <!-- Dropdown Filter -->
          <ng-container
            *ngIf="
              filter.type === 'dropdown' &&
              getFilterControl(filter.key) as control
            "
          >
            <p-dropdown
              [inputId]="'filtro-' + filter.key"
              [options]="filter.options"
              [formControl]="control"
              optionLabel="label"
              optionValue="value"
              [placeholder]="filter.placeholder || filter.label"
              appendTo="body"
              class="w-full"
              [style]="{ width: '100%' }"
            ></p-dropdown>
          </ng-container>
          <!-- Calendar Filter -->
          <p-calendar
            *ngIf="
              filter.type === 'calendar' &&
              getFilterControl(filter.key) as control
            "
            [formControl]="control"
            dateFormat="dd/mm/yy"
            [placeholder]="filter.placeholder || filter.label"
            appendTo="body"
            class="w-full"
            [showButtonBar]="true"
            [autofocus]="false"
            [selectionMode]="filter.dateConfig?.selectionMode ?? 'single'"
            tabindex="-1"
          ></p-calendar>

          <input
            *ngIf="
              filter.type === 'date' && getFilterControl(filter.key) as control
            "
            pInputText
            type="date"
            [id]="'filtro-' + filter.key"
            [formControl]="control"
            class="w-full"
          />

          <!-- Tema Select Filter -->
          <app-tema-select
            *ngIf="
              filter.type === 'tema-select' &&
              getFilterControl(filter.key) as control
            "
            [controlTemas]="control"
          ></app-tema-select>

          <!-- Dificultad Dropdown Filter -->
          <app-dificultad-dropdown
            *ngIf="
              filter.type === 'dificultad-dropdown' &&
              getFilterControl(filter.key) as control
            "
            [formControlDificultad]="control"
            [isDoingTest]="filter.isDoingTest || false"
            [isFlashcards]="filter.isFlashcards || false"
          ></app-dificultad-dropdown>

          <!-- Oposicion Picker Filter -->
          <app-oposicion-picker
            *ngIf="
              filter.type === 'oposicion-picker' &&
              getFilterControl(filter.key) as control
            "
            context="catalogo"
            [oposiciones]="control.value || []"
            [allowAdd]="true"
            (updateSelection)="control.setValue($event)"
          ></app-oposicion-picker>

          <!-- Comunidad Dropdown Filter -->
          <app-comunidad-dropdown
            *ngIf="
              filter.type === 'comunidad-dropdown' &&
              getFilterControl(filter.key) as control
            "
            [formControl]="control"
            [placeholder]="filter.placeholder || filter.label"
            [multiple]="true"
          ></app-comunidad-dropdown>

          <!-- Toggle Filter -->
          <div
            *ngIf="
              filter.type === 'toggle' &&
              getFilterControl(filter.key) as control
            "
            class="flex align-items-center gap-2"
          >
            <p-inputSwitch [formControl]="control"></p-inputSwitch>
            <label class="text-sm">{{
              filter.placeholder || 'Activar filtro'
            }}</label>
          </div>
        </div>

        <!-- Botones de acción -->
        <div class="flex gap-2 mt-3">
          <p-button
            label="Limpiar filtros"
            icon="pi pi-times"
            styleClass="p-button-outlined"
            (click)="clearFilters(); showFiltersDialog = false"
            class="flex-1"
            [style]="{ width: '100%' }"
          ></p-button>
          <p-button
            label="Aplicar"
            icon="pi pi-check"
            (click)="applyFilters()"
            class="flex-1"
            [style]="{ width: '100%' }"
          ></p-button>
        </div>
      </div>
    </p-dialog>
  `,
  styleUrls: ['./generic-list.component.scss'],
})
export class GenericListComponent<T>
  extends SharedGridComponent<T>
  implements OnInit, OnDestroy
{
  @Input() itemTemplate!: TemplateRef<any>;
  @Input() showPagination: boolean = true;
  @Input() autoItemHeight = false;
  @Input() interactiveRows = true;
  // El padre restaura y actualiza la paginación y los filtros de la URL.
  @Input() restoreListState = false;
  @Input() syncRouteFilters = false;
  @Input() stackActionsOnMobile = false;
  @Input() filters?: FilterConfig[];
  @Input() mode: GenericListMode = 'overview';
  @Input() singleSelection = false;
  @Input() selectionDisabled = false;
  @Input() bulkActions: readonly BulkListAction[] = [];
  // El controlador publica su selección en el mismo gesto en que la acepta.
  @Input() bulkSelectionIds?: Signal<readonly (string | number)[]>;
  @Input() bulkSelectionActive = false;
  @Input() bulkBusy = false;
  @Input() getSelectionBlockReason: (item: T) => string | undefined = () =>
    undefined;
  @Input() rowsPerPageOptions?: number[];
  @Input() selectedItemIds: (string | number)[] = [];
  @Input() getSelectionLabel: (item: T) => string = (item) =>
    `Seleccionar elemento ${this.getItemId(item)}`;
  @Input() getItemId: (item: T) => string | number = (item: any) => item.id;
  @Input() set sharedPagination(value: typeof this.pagination) {
    if (value) this.pagination = value;
  }
  @Output() onItemClick = new EventEmitter<T>();
  @Output() filtersChanged = new EventEmitter<any>();
  @Output() filtersRestored = new EventEmitter<
    Record<string, unknown> | undefined
  >();
  @Output() selectionChange = new EventEmitter<(string | number)[]>();
  @Output() bulkSelectionActiveChange = new EventEmitter<boolean>();
  @Output() bulkAction = new EventEmitter<string>();
  @ViewChild('pageCheckbox')
  private pageCheckbox?: ElementRef<HTMLInputElement>;
  @ViewChild('bulkActivator')
  private bulkActivator?: ElementRef<HTMLButtonElement>;

  public showFiltersDialog = false;
  private fb = new FormBuilder();
  private readonly destroyRef = inject(DestroyRef);
  filterControls: Map<string, FormControl> = new Map();
  public Rol = Rol;
  private loadedSource?: Observable<PaginatedResult<T> | null>;
  private loadedRequest?: PaginationFilter;

  get hasBulkActions(): boolean {
    return (
      this.mode === 'overview' &&
      !this.singleSelection &&
      !!this.bulkSelectionIds &&
      this.bulkActions.length > 0
    );
  }

  get isBulkSelection(): boolean {
    return this.hasBulkActions && this.bulkSelectionActive;
  }

  get displayMode(): GenericListMode {
    return this.isBulkSelection ? 'selection' : this.mode;
  }

  get selectionIds(): readonly (string | number)[] {
    return this.isBulkSelection && this.bulkSelectionIds
      ? this.bulkSelectionIds()
      : this.selectedItemIds;
  }

  get hasCurrentPage(): boolean {
    return (
      this.loadedSource === this.fetchItems$() &&
      this.loadedRequest === this.pagination()
    );
  }

  get visibleFilters() {
    return this.displayMode === 'selection'
      ? this.filters?.filter((filter) => !filter.hideInSelection)
      : this.filters;
  }

  // Envuelve el fetch entrante para actualizar el total en el paginador
  public internalFetch$ = computed(() => {
    const source$ = this.fetchItems$();
    return defer(() => {
      const request = this.pagination();
      return source$.pipe(
        tap((res) => {
          if (res) {
            this.lastLoadedPagination = res;
            this.loadedSource = source$;
            this.loadedRequest = request;
          } else {
            this.loadedRequest = undefined;
          }
        }),
      );
    });
  });

  constructor(
    override router: Router,
    override route: ActivatedRoute,
    private changeDetectorRef: ChangeDetectorRef,
  ) {
    super();
  }

  override ngOnInit() {
    this.initializeFilters();
    if (this.restoreListState) {
      if (this.routeSyncEnabled) {
        this.route.queryParamMap
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((params) => {
            this.restoreFilterControls(params);
          });
      }
      return;
    }
    if (!this.routeSyncEnabled) return;
    if (this.syncRouteFilters) {
      // El dueño de sharedPagination restaura su página y búsqueda.
      this.route.queryParamMap
        .pipe(
          map((params) =>
            Object.fromEntries(
              (this.filters ?? []).map(({ key }) => [key, params.get(key)]),
            ),
          ),
          distinctUntilChanged(isEqual),
          observeOn(asapScheduler),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((params) => {
          this.restoreFilterControls({ get: (key) => params[key] ?? null });
          this.filtersRestored.emit(this.collectFilters());
        });
      return;
    }
    super.ngOnInit();
    setTimeout(() => this.loadFiltersFromQueryParams(), 0);
  }

  private restoreFilterControls(params: Pick<ParamMap, 'get'>) {
    for (const filter of this.filters ?? []) {
      const value = params.get(filter.key);
      this.getFilterControl(filter.key).setValue(
        value === null
          ? (filter.defaultValue ?? null)
          : this.decodeFilterValue(filter, value),
        { emitEvent: false },
      );
    }
  }

  private initializeFilters() {
    if (this.filters) {
      this.filters.forEach((filter) => {
        const control = this.fb.control(filter.defaultValue || null);
        this.filterControls.set(filter.key, control);
      });
    }
  }

  private loadFiltersFromQueryParams() {
    const queryParams = this.route.snapshot.queryParams;
    let hasLoadedFilters = false;

    this.filterControls.forEach((control, key) => {
      const paramValue = queryParams[key];
      if (paramValue !== undefined) {
        const filter = this.filters?.find((f) => f.key === key);
        if (filter) {
          const decodedValue = this.decodeFilterValue(filter, paramValue);
          control.setValue(decodedValue);
          hasLoadedFilters = true;
        } else {
          console.warn(`Filtro no encontrado para key: ${key}`);
        }
      }
    });

    // Si se cargaron filtros y se debe aplicar automáticamente
    if (hasLoadedFilters) {
      // Usar setTimeout para asegurar que los controles estén inicializados
      setTimeout(() => {
        this.updateFilters();
        this.forceControlSync();
      }, 100);
    }
  }

  private forceControlSync() {
    // Forzar la detección de cambios en todos los controles
    this.filterControls.forEach((control) => {
      control.updateValueAndValidity();
      control.markAsTouched();
      control.markAsDirty();
    });

    // Forzar la detección de cambios en Angular
    this.changeDetectorRef.detectChanges();
  }

  private encodeFilterValue(filter: FilterConfig, value: any): string {
    if (value === null || value === undefined || value === '') {
      return '';
    }

    // Casos especiales
    if (filter.specialCaseKey === 'rangeDate' && Array.isArray(value)) {
      return `${value[0]?.getTime() || ''},${value[1]?.getTime() || ''}`;
    }

    // Arrays - filtrar valores nulos y convertir a string
    if (Array.isArray(value)) {
      const validValues = value.filter(
        (v) => v !== null && v !== undefined && v !== '',
      );
      return validValues.map((v) => v.toString()).join(',');
    }

    // Fechas
    if (value instanceof Date) {
      return value.getTime().toString();
    }

    // Valores simples (incluyendo dropdowns)
    if (typeof value === 'boolean') {
      return value.toString();
    }
    return value.toString();
  }

  private decodeFilterValue(filter: FilterConfig, encodedValue: string): any {
    if (!encodedValue || encodedValue === '') {
      return null;
    }

    // Casos especiales
    if (filter.specialCaseKey === 'rangeDate') {
      const [start, end] = encodedValue.split(',');
      return [
        start ? new Date(parseInt(start)) : null,
        end ? new Date(parseInt(end)) : null,
      ];
    }

    // Arrays - manejar tanto strings como números
    if (filter.type === 'tema-select' || filter.type === 'oposicion-picker') {
      const values = encodedValue.split(',');
      return values
        .map((v) => {
          if (v === 'null' || v === '') return null;
          // Intentar convertir a número si es posible
          const numValue = parseInt(v);
          return isNaN(numValue) ? v : numValue;
        })
        .filter((v) => v !== null);
    }

    if (filter.type === 'toggle') return encodedValue === 'true';

    // Dropdown simple - devolver valor único
    if (filter.type === 'dropdown') {
      if (encodedValue === 'null' || encodedValue === '') return null;

      // Manejar valores booleanos
      if (encodedValue === 'true') return true;
      if (encodedValue === 'false') return false;

      // Intentar convertir a número si es posible
      const numValue = parseInt(encodedValue);
      return isNaN(numValue) ? encodedValue : numValue;
    }

    // Fechas
    if (
      filter.type === 'calendar' &&
      filter.dateConfig?.selectionMode !== 'range'
    ) {
      return new Date(parseInt(encodedValue));
    }

    // Valores simples
    return encodedValue;
  }

  private saveFiltersToQueryParams(where: any) {
    if (!this.routeSyncEnabled) return;
    const queryParams: any = { ...this.route.snapshot.queryParams };

    // Limpiar TODOS los filtros anteriores (no solo los que están en filterControls)
    this.filterControls.forEach((_, key) => {
      delete queryParams[key];
    });

    // Guardar solo los filtros que tienen valores válidos
    Object.keys(where).forEach((key) => {
      const filter = this.filters?.find((f) => f.key === key);
      if (filter) {
        const value = where[key];
        const encodedValue = this.encodeFilterValue(filter, value);
        if (encodedValue && encodedValue !== '') {
          queryParams[key] = encodedValue;
        }
      }
    });
    this.updateQueryParamsFilters(queryParams);
  }

  updateQueryParamsFilters(queryParams: any) {
    if (!this.routeSyncEnabled) return;
    const currentQueryParams = { ...this.route.snapshot.queryParams };

    // Limpiar TODOS los filtros anteriores
    this.filterControls.forEach((_, key) => {
      delete currentQueryParams[key];
    });

    // Añadir solo los filtros activos
    Object.keys(queryParams).forEach((key) => {
      if (queryParams[key] !== undefined && queryParams[key] !== '') {
        currentQueryParams[key] = queryParams[key];
      }
    });

    if (this.syncRouteFilters) {
      const { skip, take, searchTerm } = this.pagination();
      Object.assign(currentQueryParams, { skip, take, searchTerm });
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: currentQueryParams,
      replaceUrl: true, // Usar replaceUrl para forzar la actualización
    });
  }

  getFilterControl(key: string): FormControl {
    return this.filterControls.get(key) as FormControl;
  }

  updateFilters() {
    this.filtersChanged.emit(this.collectFilters());
  }

  private collectFilters(): Record<string, unknown> | undefined {
    const where: any = {};
    let hasFilters = false;

    this.filterControls.forEach((control, key) => {
      const value = control.value;
      if (value !== null && value !== undefined && value !== '') {
        const filter = this.filters?.find((f) => f.key === key);

        if (filter?.filterInterpolation) {
          const processedValue = filter.filterInterpolation(value);
          if (Object.keys(processedValue).length > 0) {
            Object.assign(where, processedValue);
            hasFilters = true;
          }
        } else {
          if (filter?.specialCaseKey) {
            const processedValue = this.processSpecialCase(filter, value);
            if (Object.keys(processedValue).length > 0) {
              Object.assign(where, processedValue);
              hasFilters = true;
            }
          } else {
            where[key] = value;
            hasFilters = true;
          }
        }
      }
    });

    return hasFilters ? where : undefined;
  }

  applyFilters() {
    // Primero actualizar los filtros internos
    this.updateFilters();
    this.showFiltersDialog = false;
    if (this.restoreListState) return;

    const where: any = {};
    this.filterControls.forEach((control, key) => {
      const value = control.value;
      // Solo incluir valores que no estén vacíos
      if (value !== null && value !== undefined && value !== '') {
        // Para arrays, verificar que no estén vacíos
        if (Array.isArray(value)) {
          if (value.length > 0) {
            where[key] = value;
          }
        } else {
          where[key] = value;
        }
      }
    });

    // Guardar en queryParams (esto limpiará automáticamente los filtros vacíos)
    this.saveFiltersToQueryParams(where);
  }

  processSpecialCase(filter: FilterConfig, value: any) {
    if (filter.specialCaseKey === 'rangeDate') {
      return {
        [filter.key]: {
          gte: value[0],
          lte: value[1],
        },
      };
    }
    return {};
  }

  clearFilters() {
    this.visibleFilters?.forEach(({ key }) =>
      this.filterControls.get(key)?.setValue(null),
    );
    this.applyFilters();
  }

  getActiveFiltersCount(): number {
    return (this.visibleFilters ?? []).filter(({ key, type }) => {
      const value = this.filterControls.get(key)?.value;
      if (value === false && type === 'toggle') return false;
      if (value === null || value === undefined || value === '') return false;
      return !Array.isArray(value) || value.length > 0;
    }).length;
  }

  hasActiveFilters(): boolean {
    return this.getActiveFiltersCount() > 0;
  }

  /**
   * Elementos que tienen su propia interacción no deben activar el click de
   * la fila. Las regiones más grandes, como una expansión con tabs, pueden
   * marcarse con `data-prevent-item-click` en su elemento raíz.
   */
  private readonly itemClickIgnoreSelector = [
    '[data-prevent-item-click]',
    'a',
    'button',
    'input',
    'select',
    'textarea',
    '[contenteditable="true"]',
    '[role="button"]',
    '[role="checkbox"]',
    '[role="combobox"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="radio"]',
    '[role="tab"]',
  ].join(', ');

  private isNestedInteractiveClick(event: MouseEvent): boolean {
    if (event.defaultPrevented) return true;

    const target = event.target;
    if (!(target instanceof Element)) return false;
    const interactive = target.closest(this.itemClickIgnoreSelector);
    return interactive !== null && interactive !== event.currentTarget;
  }

  handleItemKeydown(item: T, event: KeyboardEvent): void {
    if (
      this.displayMode !== 'overview' ||
      !this.interactiveRows ||
      event.target !== event.currentTarget ||
      (event.key !== 'Enter' && event.key !== ' ')
    ) {
      return;
    }
    event.preventDefault();
    this.onItemClick.emit(item);
  }

  // Métodos para modo selección
  handleItemClick(item: T, event?: MouseEvent) {
    if (event && this.isNestedInteractiveClick(event)) return;

    if (this.displayMode === 'selection') {
      this.toggleItemSelection(item);
    } else if (this.interactiveRows) {
      this.onItemClick.emit(item);
    }
  }

  toggleItemSelection(item: T) {
    if (
      this.displayMode !== 'selection' ||
      this.selectionDisabled ||
      (this.isBulkSelection && !this.canToggleBulkItem(item))
    )
      return;
    const itemId = this.getItemId(item);
    const currentSelection = [...this.selectionIds];
    const index = currentSelection.indexOf(itemId);

    if (this.singleSelection) {
      const newSelection = index > -1 ? [] : [itemId];
      this.selectionChange.emit(newSelection);
    } else {
      if (index > -1) {
        currentSelection.splice(index, 1);
      } else {
        currentSelection.push(itemId);
      }
      this.selectionChange.emit(currentSelection);
    }
  }

  isItemSelected(item: T): boolean {
    if (this.isBulkSelection && this.getSelectionBlockReason(item))
      return false;
    const itemId = this.getItemId(item);
    return this.selectionIds.includes(itemId);
  }

  get eligiblePageItems(): T[] {
    if (!this.isBulkSelection) return this.lastLoadedPagination?.data ?? [];
    if (!this.hasCurrentPage) return [];
    return this.lastLoadedPagination.data.filter(
      (item) => !this.getSelectionBlockReason(item),
    );
  }

  get selectedInPage(): number {
    return this.eligiblePageItems.filter((item) => this.isItemSelected(item))
      .length;
  }

  get isPagePartiallySelected(): boolean {
    const selected = this.selectedInPage;
    return selected > 0 && selected < this.eligiblePageItems.length;
  }

  get canSelectPage(): boolean {
    return (
      this.displayMode === 'selection' &&
      !this.singleSelection &&
      !this.selectionDisabled &&
      !this.bulkBusy &&
      this.eligiblePageItems.length > 0
    );
  }

  isAllSelected(): boolean {
    const eligible = this.eligiblePageItems;
    return (
      eligible.length > 0 && eligible.every((item) => this.isItemSelected(item))
    );
  }

  toggleSelectAll() {
    if (!this.canSelectPage) return;
    const pageIds = new Set(
      this.eligiblePageItems.map((item) => this.getItemId(item)),
    );
    const selection = this.isAllSelected()
      ? this.selectionIds.filter((id) => !pageIds.has(id))
      : [...new Set([...this.selectionIds, ...pageIds])];
    this.selectionChange.emit(selection);
  }

  toggleBulkSelection(): void {
    if (this.hasBulkActions && !this.bulkBusy) {
      this.bulkSelectionActiveChange.emit(!this.isBulkSelection);
    }
  }

  clearBulkSelection(): void {
    if (!this.isBulkSelection || this.bulkBusy || !this.selectionIds.length)
      return;
    const focusTarget = this.canSelectPage
      ? this.pageCheckbox
      : this.bulkActivator;
    focusTarget?.nativeElement.focus();
    this.selectionChange.emit([]);
  }

  canToggleBulkItem(item: T): boolean {
    return (
      this.hasCurrentPage &&
      !this.bulkBusy &&
      !this.selectionDisabled &&
      !this.getSelectionBlockReason(item)
    );
  }

  canRunBulkAction(action: BulkListAction): boolean {
    return (
      this.isBulkSelection &&
      this.bulkActions.includes(action) &&
      !this.bulkBusy &&
      this.selectionIds.length > 0 &&
      (action.canRun?.(this.selectionIds) ?? true)
    );
  }

  runBulkAction(action: BulkListAction): void {
    if (this.canRunBulkAction(action)) this.bulkAction.emit(action.id);
  }

  changeItemCheckbox(checkbox: HTMLInputElement, item: T): void {
    // Restaura lo dibujado antes del gesto. El siguiente repintado refleja
    // sólo el estado que haya aceptado el consumidor.
    checkbox.checked = checkbox.defaultChecked;
    this.toggleItemSelection(item);
  }

  changePageCheckbox(checkbox: HTMLInputElement): void {
    checkbox.checked = checkbox.defaultChecked;
    checkbox.indeterminate = checkbox.getAttribute('aria-checked') === 'mixed';
    this.toggleSelectAll();
  }

  selectWithEnter(event: Event, item: T): void {
    event.preventDefault();
    if (!(event instanceof KeyboardEvent && event.repeat)) {
      this.toggleItemSelection(item);
    }
  }
}
