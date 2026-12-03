import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, BehaviorSubject } from 'rxjs';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PrimeNGConfig } from 'primeng/api';
import { COMMON_TEST_PROVIDERS } from '../../testing';
import { PaginatedResult } from '../models/pagination.model';
import { GenericListComponent } from './generic-list.component';

describe('GenericListComponent', () => {
  let component: GenericListComponent<{ id: number }>;
  let fixture: ComponentFixture<GenericListComponent<{ id: number }>>;
  let emittedSelections: (string | number)[][];
  let routeParams: BehaviorSubject<ParamMap>;

  beforeEach(async () => {
    routeParams = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [GenericListComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        provideNoopAnimations(),
        { provide: PrimeNGConfig, useClass: PrimeNGConfig },
        { provide: ActivatedRoute, useValue: { queryParamMap: routeParams } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GenericListComponent<{ id: number }>);
    component = fixture.componentInstance;
    component.routeSyncEnabled = false;
    component.fetchItems$ = signal(
      of({
        data: [{ id: 1 }, { id: 2 }, { id: 3 }],
        pagination: { skip: 0, take: 10, searchTerm: '', count: 3 },
      }),
    );
    component.mode = 'selection';
    component.getItemId = (item) => item.id;
    component.lastLoadedPagination = {
      data: [{ id: 1 }, { id: 2 }, { id: 3 }],
      pagination: { skip: 0, take: 10, searchTerm: '', count: 3 },
    } as any;
    emittedSelections = [];
    component.selectionChange.subscribe((ids) => emittedSelections.push(ids));
  });

  it('restaura filtros de URL sin tratar un cambio de página como cambio de filtros', async () => {
    component.routeSyncEnabled = true;
    component.syncRouteFilters = true;
    component.filters = [
      {
        key: 'origen',
        label: 'Origen',
        type: 'dropdown',
        hideInSelection: true,
      },
    ];
    const restored = jest.fn();
    component.filtersRestored.subscribe(restored);
    routeParams.next(convertToParamMap({ origen: 'ALUMNOS', skip: 10 }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(restored).toHaveBeenLastCalledWith({ origen: 'ALUMNOS' });

    routeParams.next(convertToParamMap({ origen: 'ALUMNOS', skip: 20 }));
    await fixture.whenStable();
    expect(restored).toHaveBeenCalledTimes(1);

    routeParams.next(convertToParamMap({ skip: 10 }));
    await fixture.whenStable();
    expect(restored).toHaveBeenLastCalledWith(undefined);
  });

  it('toggleItemSelection con singleSelection=false acumula selección', () => {
    component.singleSelection = false;
    component.selectedItemIds = [];

    component.toggleItemSelection({ id: 1 });
    expect(emittedSelections).toContainEqual([1]);

    component.selectedItemIds = [1];
    component.toggleItemSelection({ id: 2 });
    expect(emittedSelections).toContainEqual([1, 2]);

    component.selectedItemIds = [1, 2];
    component.toggleItemSelection({ id: 1 });
    expect(emittedSelections).toContainEqual([2]);
  });

  it('toggleItemSelection con singleSelection=true reemplaza selección', () => {
    component.singleSelection = true;
    component.selectedItemIds = [];

    component.toggleItemSelection({ id: 1 });
    expect(emittedSelections).toContainEqual([1]);

    component.selectedItemIds = [1];
    component.toggleItemSelection({ id: 2 });
    expect(emittedSelections).toContainEqual([2]);

    component.selectedItemIds = [2];
    component.toggleItemSelection({ id: 2 });
    expect(emittedSelections).toContainEqual([]);
  });

  it('toggleSelectAll añade o quita solo los elementos de la página actual', () => {
    component.singleSelection = false;
    component.selectedItemIds = [9, 1];

    component.toggleSelectAll();
    expect(emittedSelections).toEqual([[9, 1, 2, 3]]);

    component.selectedItemIds = [9, 1, 2, 3];
    emittedSelections = [];
    component.toggleSelectAll();
    expect(emittedSelections).toEqual([[9]]);
  });

  describe('selección masiva declarada por el consumidor', () => {
    const action = { id: 'publicar', label: 'Publicar' };
    const selection = signal<readonly (string | number)[]>([]);
    let acceptSelection: (ids: (string | number)[]) => boolean;
    const screen = () => fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      Array.from(screen().querySelectorAll('button')).find(
        (element) =>
          (element.getAttribute('aria-label') ??
            element.textContent?.trim()) === text,
      );
    const checkbox = (name: string) =>
      screen().querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
    const toolbar = () =>
      screen().querySelector('[aria-label="Acciones de la selección"]');

    beforeEach(() => {
      selection.set([]);
      acceptSelection = () => true;
      component.mode = 'overview';
      component.bulkActions = [action];
      component.bulkSelectionIds = selection.asReadonly();
      component.bulkSelectionActiveChange.subscribe(
        (active) => (component.bulkSelectionActive = active),
      );
      component.selectionChange.subscribe((ids) => {
        if (component.mode === 'selection') component.selectedItemIds = ids;
        else if (acceptSelection(ids)) selection.set(ids);
      });
    });

    it('mantiene la interacción normal cuando el consumidor no declara acciones', () => {
      component.bulkActions = [];
      component.bulkSelectionActive = true;
      selection.set([1]);
      const onItemClick = jest.fn();
      component.onItemClick.subscribe(onItemClick);
      fixture.detectChanges();

      expect(button('Seleccionar')).toBeUndefined();
      expect(screen().querySelector('input[type="checkbox"]')).toBeNull();
      expect(toolbar()).toBeNull();
      screen().querySelector<HTMLElement>('.item-container')!.click();
      expect(onItemClick).toHaveBeenCalledWith({ id: 1 });
    });

    it('alterna el modo, marca sólo filas elegibles y conserva los IDs de otras vistas', () => {
      component.getSelectionBlockReason = ({ id }) =>
        id === 3 ? 'Sin permiso' : undefined;
      fixture.detectChanges();
      button('Seleccionar')!.click();
      fixture.detectChanges();

      expect(button('Salir de selección')).toBeDefined();
      expect(toolbar()).toBeNull();
      const master = checkbox('Seleccionar página');
      expect(master.checked).toBe(false);
      expect(master.indeterminate).toBe(false);
      expect(checkbox('Seleccionar elemento 3').disabled).toBe(true);
      expect(screen().textContent).toContain('Sin permiso');

      selection.set([9]);
      checkbox('Seleccionar elemento 1').click();
      fixture.detectChanges();
      expect(selection()).toEqual([9, 1]);
      expect(master.checked).toBe(false);
      expect(master.indeterminate).toBe(true);
      expect(toolbar()?.textContent).toContain('1 en otras vistas');

      master.click();
      fixture.detectChanges();
      expect(selection()).toEqual([9, 1, 2]);
      expect(master.checked).toBe(true);
      expect(master.indeterminate).toBe(false);
      expect(checkbox('Seleccionar elemento 3').checked).toBe(false);

      master.click();
      fixture.detectChanges();
      expect(selection()).toEqual([9]);
      button('Desmarcar')!.click();
      fixture.detectChanges();
      expect(selection()).toEqual([]);
      expect(toolbar()).toBeNull();
      button('Salir de selección')!.click();
      fixture.detectChanges();
      expect(checkbox('Seleccionar página')).toBeNull();
    });

    it('acumula dos gestos consecutivos sin repintar y conserva el rechazo del controlador', () => {
      component.bulkSelectionActive = true;
      acceptSelection = (ids) => ids.length <= 2;
      fixture.detectChanges();

      const first = checkbox('Seleccionar elemento 1');
      const second = checkbox('Seleccionar elemento 2');
      const third = checkbox('Seleccionar elemento 3');
      first.click();
      second.click();
      third.click();
      expect(emittedSelections).toEqual([[1], [1, 2], [1, 2, 3]]);
      expect(selection()).toEqual([1, 2]);

      fixture.detectChanges();
      expect(first.checked).toBe(true);
      expect(second.checked).toBe(true);
      expect(third.checked).toBe(false);
      expect(checkbox('Seleccionar página').indeterminate).toBe(true);
      expect(toolbar()?.textContent).toContain('2 seleccionadas');
    });

    it('ignora teclado y cabecera mientras se carga una página nueva o hay una acción ocupada', () => {
      const primera = {
        data: [{ id: 1 }],
        pagination: { ...component.pagination(), count: 25 },
      };
      const source = signal<Observable<PaginatedResult<{ id: number }> | null>>(
        of(primera),
      );
      component.fetchItems$ = source;
      component.bulkSelectionActive = true;
      fixture.detectChanges();
      const master = checkbox('Seleccionar página');

      const siguiente = new Subject<typeof primera>();
      component.pagination.update((page) => ({ ...page, skip: 10 }));
      source.set(siguiente);
      // Rechaza cualquier evento de la vista anterior antes de que Angular retire sus filas.
      component.toggleSelectAll();
      checkbox('Seleccionar elemento 1').dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      );
      fixture.detectChanges();
      expect(master.disabled).toBe(true);
      expect(emittedSelections).toEqual([]);

      siguiente.next({
        data: [{ id: 2 }],
        pagination: { ...component.pagination(), count: 25 },
      });
      fixture.detectChanges();
      expect(master.disabled).toBe(false);
      component.bulkBusy = true;
      fixture.detectChanges();
      expect(master.disabled).toBe(true);
      expect(button('Salir de selección')!.disabled).toBe(true);
    });

    it('evalúa cada acción contra la selección completa y revalida al ejecutarla', () => {
      const restringida = {
        ...action,
        canRun: (ids: readonly (string | number)[]) => ids.length === 1,
      };
      component.bulkActions = [
        restringida,
        { id: 'exportar', label: 'Exportar' },
      ];
      component.bulkSelectionActive = true;
      selection.set([1, 9]);
      const run = jest.fn();
      component.bulkAction.subscribe(run);
      fixture.detectChanges();

      expect(button('Publicar')!.disabled).toBe(true);
      component.runBulkAction(restringida);
      button('Exportar')!.click();
      expect(run).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledWith('exportar');
    });

    it('mantiene el modo de selección heredado incluso si se declaran acciones', () => {
      component.mode = 'selection';
      component.singleSelection = true;
      fixture.detectChanges();
      expect(button('Seleccionar')).toBeUndefined();
      expect(checkbox('Seleccionar página')).toBeNull();
      expect(
        screen().querySelectorAll('.selection-checkbox-container').length,
      ).toBe(3);

      screen().querySelectorAll<HTMLElement>('.item-container')[0].click();
      screen().querySelectorAll<HTMLElement>('.item-container')[1].click();
      expect(emittedSelections).toEqual([[1], [2]]);
      fixture.detectChanges();
      expect(toolbar()).toBeNull();
    });
  });

  describe('handleItemClick en modo overview', () => {
    const item = { id: 1 };

    const invokeFromTarget = (
      target: HTMLElement,
      container: HTMLElement = target,
    ) => {
      const host = document.createElement('div');
      host.appendChild(container);
      document.body.appendChild(host);

      let clickEvent: MouseEvent | undefined;
      host.addEventListener('click', (event) => {
        clickEvent = event;
      });
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      component.handleItemClick(item, clickEvent!);
      host.remove();
    };

    it('emite el click de la fila cuando se pulsa una zona normal', () => {
      component.mode = 'overview';
      const onItemClick = jest.fn();
      component.onItemClick.subscribe(onItemClick);

      invokeFromTarget(document.createElement('div'));

      expect(onItemClick).toHaveBeenCalledWith(item);
    });

    it('permite abrir la fila con teclado sin interceptar controles internos', () => {
      component.mode = 'overview';
      const onItemClick = jest.fn();
      component.onItemClick.subscribe(onItemClick);
      const fila = document.createElement('div');
      fila.setAttribute('role', 'button');
      const accion = document.createElement('button');
      fila.appendChild(accion);
      fila.addEventListener('keydown', (event) =>
        component.handleItemKeydown(item, event),
      );

      const intro = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      fila.dispatchEvent(intro);
      expect(intro.defaultPrevented).toBe(true);
      expect(onItemClick).toHaveBeenCalledTimes(1);

      accion.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
      );
      expect(onItemClick).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['un botón', () => document.createElement('button')],
      [
        'una pestaña',
        () => {
          const tab = document.createElement('a');
          tab.setAttribute('role', 'tab');
          return tab;
        },
      ],
      [
        'una región marcada como interactiva',
        () => {
          const region = document.createElement('div');
          region.dataset['preventItemClick'] = 'true';
          return region;
        },
      ],
    ])('ignora el click que nace en %s', (_label, createTarget) => {
      component.mode = 'overview';
      const onItemClick = jest.fn();
      component.onItemClick.subscribe(onItemClick);

      const region = createTarget();
      const child = document.createElement('span');
      region.appendChild(child);
      invokeFromTarget(child, region);

      expect(onItemClick).not.toHaveBeenCalled();
    });
  });
});
