import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ToastrService } from 'ngx-toastr';
import { of, Subject, throwError } from 'rxjs';
import { PaginationFilter } from '../models/pagination.model';
import { Rol } from '../models/user.model';
import { EliminacionMasivaBancoComponent } from './eliminacion-masiva-banco.component';

describe('EliminacionMasivaBancoComponent', () => {
  const toast = { success: jest.fn(), warning: jest.fn(), error: jest.fn() };
  let componente: EliminacionMasivaBancoComponent;
  let filtro: WritableSignal<PaginationFilter>;
  const propia = { id: 1, createdById: 7 };

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [EliminacionMasivaBancoComponent],
      providers: [{ provide: ToastrService, useValue: toast }],
    });
    componente = TestBed.createComponent(
      EliminacionMasivaBancoComponent,
    ).componentInstance;
    componente.actor = { id: 7, rol: Rol.ALUMNO };
    componente.banco = 'preguntas';
    filtro = signal({ skip: 0, take: 10, searchTerm: '' });
    componente.filtro = filtro;
    componente.solicitudCargada = filtro();
    componente.resultado = {
      data: [propia],
      pagination: { ...filtro(), count: 15 },
    };
  });

  it('conserva las marcas al paginar y descarta eventos de una página que ya no está vigente', () => {
    expect(componente.activo).toBe(false);
    componente.cambiarModo(true);
    componente.cambiarSeleccion([1]);
    filtro.update((pagina) => ({ ...pagina, skip: 10 }));
    componente.cambiarSeleccion([1, 2]);
    expect(componente.ids()).toEqual([1]);

    componente.resultado = {
      data: [{ ...propia, id: 12 }],
      pagination: { ...filtro(), count: 15 },
    };
    componente.solicitudCargada = filtro();
    componente.cambiarSeleccion([1, 12]);
    expect(componente.ids()).toEqual([1, 12]);
    componente.cambiarModo(false);
    expect(componente.ids()).toEqual([]);
    expect(componente.activo).toBe(false);
  });

  it('ofrece todos los resultados sólo al seleccionar todas las filas elegibles', async () => {
    componente.resultado!.data = [
      propia,
      { ...propia, id: 2 },
      { ...propia, id: 3, examenId: 4 },
      { id: 4, createdById: 8 },
    ];
    const obtenerIds = jest.fn(() => of({ ids: [1, 2, 3, 4, 10] }));
    componente.obtenerIds = obtenerIds;
    componente.cambiarModo(true);
    componente.cambiarSeleccion([1, 3, 4, 5]);
    expect(componente.ids()).toEqual([1]);
    expect(componente.mostrarSeleccionResultados).toBe(false);
    await componente.seleccionarResultados();
    expect(obtenerIds).not.toHaveBeenCalled();

    componente.cambiarSeleccion([1, 2]);
    expect(componente.mostrarSeleccionResultados).toBe(true);
    await componente.seleccionarResultados();
    expect(obtenerIds).toHaveBeenCalledWith({
      searchTerm: '',
      where: undefined,
    });
    expect(componente.ids()).toEqual([1, 2, 10]);
    expect(componente.mostrarSeleccionResultados).toBe(false);
  });

  it('bloquea cambios durante la petición y descarta IDs de una vista que cambió y se restauró', async () => {
    const idsPendientes = new Subject<{ ids: number[] }>();
    componente.obtenerIds = () => idsPendientes;
    componente.cambiarModo(true);
    componente.cambiarSeleccion([1]);
    const peticion = componente.seleccionarResultados();
    expect(componente.bloqueado).toBe(true);
    componente.cambiarSeleccion([]);
    componente.cambiarModo(false);
    expect(componente.activo).toBe(true);
    expect(componente.ids()).toEqual([1]);

    filtro.update((pagina) => ({ ...pagina, searchTerm: 'otro filtro' }));
    filtro.update((pagina) => ({ ...pagina, searchTerm: '' }));
    idsPendientes.next({ ids: [1, 10] });
    await peticion;
    expect(componente.ids()).toEqual([1]);
    expect(componente.bloqueado).toBe(false);
  });

  it('oculta el modo y protege la revisión individual sin el permiso esperado', async () => {
    componente.soloAcademia = true;
    const revisar = jest.fn();
    componente.revisar = revisar;

    componente.cambiarModo(true);
    await componente.abrirRevisionIndividual(propia);
    expect(componente.activo).toBe(false);
    expect(revisar).not.toHaveBeenCalled();
  });

  it('envía los IDs revisados y recarga el listado si la selección se quedó obsoleta', async () => {
    const revisar = jest.fn(() =>
      of({
        tamanoPagina: 25,
        respuestasVinculadas: 0,
        temas: [],
        entradas: [],
      }),
    );
    const borrar = jest.fn(() => throwError(() => ({ status: 409 })));
    const actualizar = jest.fn();
    componente.revisar = revisar;
    componente.borrar = borrar;
    componente.actualizarListado.subscribe(actualizar);
    componente.cambiarModo(true);
    componente.cambiarSeleccion([1]);
    await componente.abrirRevision();
    expect(componente.mostrandoRevision).toBe(true);

    await componente.confirmarEliminacion();
    expect(revisar).toHaveBeenCalledWith([1]);
    expect(borrar).toHaveBeenCalledWith([1]);
    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(componente.mostrandoRevision).toBe(false);
    expect(componente.ids()).toEqual([]);
  });

  it('revisa una entrada individual sin activar ni modificar la selección', async () => {
    const revisar = jest.fn(() =>
      of({
        tamanoPagina: 25,
        respuestasVinculadas: 4,
        temas: [],
        entradas: [],
      }),
    );
    const borrar = jest.fn(() => of({ eliminadas: 1 }));
    componente.revisar = revisar;
    componente.borrar = borrar;

    await componente.abrirRevisionIndividual(propia);
    expect(revisar).toHaveBeenCalledWith([1]);
    expect(componente.revision?.respuestasVinculadas).toBe(4);
    expect(componente.activo).toBe(false);
    expect(componente.ids()).toEqual([]);
    expect(borrar).not.toHaveBeenCalled();

    await componente.confirmarEliminacion();
    expect(borrar).toHaveBeenCalledWith([1]);
  });

  it('impide confirmar si la revisión no trae un recuento válido de respuestas', async () => {
    componente.revisar = () =>
      of({
        tamanoPagina: 25,
        respuestasVinculadas: -1,
        temas: [],
        entradas: [],
      });
    const borrar = jest.fn(() => of({ eliminadas: 1 }));
    componente.borrar = borrar;

    await componente.abrirRevisionIndividual(propia);
    await componente.confirmarEliminacion();

    expect(componente.mostrandoRevision).toBe(false);
    expect(borrar).not.toHaveBeenCalled();
  });
});
