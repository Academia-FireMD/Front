import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { TipoAcceso } from '../../models/examen.model';
import { Rol } from '../../../shared/models/user.model';
import { COMMON_TEST_PROVIDERS } from '../../../testing';

import { ExamenesDashboardAdminDetailviewComponent } from './examenes-dashboard-admin-detailview.component';

describe('ExamenesDashboardAdminDetailviewComponent', () => {
  let component: ExamenesDashboardAdminDetailviewComponent;
  let fixture: ComponentFixture<ExamenesDashboardAdminDetailviewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ExamenesDashboardAdminDetailviewComponent],
      providers: [...COMMON_TEST_PROVIDERS],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(
      ExamenesDashboardAdminDetailviewComponent,
    );
    component = fixture.componentInstance;
  });

  it('protege aportes ajenos y roles desconocidos sin afectar contenido de academia', () => {
    Object.defineProperty(component, 'actorBanco', {
      value: signal({ id: 5, rol: Rol.ADMIN }),
    });
    expect(
      component.puedeEliminarPreguntaColaborativa({
        createdById: null,
        createdBy: null,
      }),
    ).toBe(true);
    expect(
      component.puedeEliminarPreguntaColaborativa({
        createdById: 6,
        createdBy: { rol: Rol.SUPERADMIN },
      }),
    ).toBe(true);
    expect(
      component.puedeEliminarPreguntaColaborativa({
        createdById: 7,
        createdBy: { rol: Rol.ALUMNO },
      }),
    ).toBe(false);
    expect(
      component.puedeEliminarPreguntaColaborativa({
        createdById: 7,
        createdBy: {},
      }),
    ).toBe(false);
    expect(
      component.puedeEliminarPreguntaColaborativa({
        examenId: 2,
        createdById: null,
      }),
    ).toBe(false);
    const confirm = jest.spyOn(component.confirmationService, 'confirm');
    component.eliminarPreguntaColaborativa({
      id: 8,
      identificador: 'P1',
      createdById: 7,
      createdBy: { rol: Rol.ALUMNO },
    });
    expect(confirm).not.toHaveBeenCalled();
    component.eliminarPreguntaColaborativa({
      id: 8,
      identificador: 'P1',
      createdById: null,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('impugnaciones de los alumnos', () => {
    let servicio: {
      getImpugnaciones$: jest.Mock;
      mantenerPregunta$: jest.Mock;
      impugnarPregunta$: jest.Mock;
      getExamenById$: jest.Mock;
    };
    const datos = {
      pendientes: 1,
      alumnos: 3,
      preguntas: [{ preguntaId: 7, anulada: false, estado: 'PENDIENTE' }],
    };

    beforeEach(() => {
      servicio = {
        getImpugnaciones$: jest.fn(() => of(datos)),
        mantenerPregunta$: jest.fn(() => of({ resueltas: 1 })),
        impugnarPregunta$: jest.fn(() => of({})),
        getExamenById$: jest.fn(() => of(null)),
      };
      (component as any).examenesService = servicio;
      jest.spyOn(component, 'getId').mockReturnValue(5);
      jest.spyOn(component as any, 'loadExamen').mockResolvedValue(undefined);
    });

    it('no enseña el bloque sin solicitudes', async () => {
      servicio.getImpugnaciones$.mockReturnValue(
        of({ pendientes: 0, alumnos: 3, preguntas: [] }),
      );
      await component.loadImpugnaciones();
      expect(component.mostrarImpugnaciones).toBe(false);

      servicio.getImpugnaciones$.mockReturnValue(of(datos));
      await component.loadImpugnaciones();
      expect(component.mostrarImpugnaciones).toBe(true);
    });

    it('un fallo de carga no rompe la página y permite reintentar', async () => {
      servicio.getImpugnaciones$.mockReturnValueOnce(
        throwError(() => new Error('500')),
      );

      await expect(component.loadImpugnaciones()).resolves.toBeUndefined();
      expect(component.errorImpugnaciones()).toBe(true);
      expect(component.mostrarImpugnaciones).toBe(true);

      await component.loadImpugnaciones();
      expect(component.errorImpugnaciones()).toBe(false);
    });

    it('no pide impugnaciones de un examen nuevo', async () => {
      jest.spyOn(component, 'getId').mockReturnValue('new');
      await component.loadImpugnaciones();
      expect(servicio.getImpugnaciones$).not.toHaveBeenCalled();
    });

    it.each([TipoAcceso.PUBLICO, TipoAcceso.COLABORATIVO])(
      'carga una sola vez con el primer examen (%s)',
      (tipoAcceso) => {
        (component as any).setLoadedExamen({ tipoAcceso });
        (component as any).setLoadedExamen({ tipoAcceso });
        expect(servicio.getImpugnaciones$).toHaveBeenCalledTimes(1);
      },
    );

    it('avisa de cuántos alumnos cambian de nota antes de anular', async () => {
      await component.loadImpugnaciones();
      component.abrirDialogoImpugnacionPorId(7, false);

      expect(component.impugnacionDialogVisible).toBe(true);
      expect(component.avisoImpugnacion).toContain('los 3 alumnos');
      expect(component.avisoImpugnacion).toContain('pregunta de reserva');
      expect(servicio.impugnarPregunta$).not.toHaveBeenCalled();
    });

    it('sin alumnos redacta el aviso sin cifra', async () => {
      servicio.getImpugnaciones$.mockReturnValue(of({ ...datos, alumnos: 0 }));
      await component.loadImpugnaciones();
      component.abrirDialogoImpugnacionPorId(7, false);

      expect(component.avisoImpugnacion).not.toMatch(/\d/);
    });

    it('anular llama con impugnada true y recarga', async () => {
      component.abrirDialogoImpugnacionPorId(7, false);
      await component.confirmarImpugnacion();

      expect(servicio.impugnarPregunta$).toHaveBeenCalledWith(5, 7, true, '');
      expect((component as any).loadExamen).toHaveBeenCalled();
      expect(servicio.getImpugnaciones$).toHaveBeenCalled();
      expect(component.impugnacionDialogVisible).toBe(false);
    });

    it('volver a contar llama con impugnada false', async () => {
      component.abrirDialogoImpugnacionPorId(7, true);
      expect(component.avisoImpugnacion).not.toContain('de reserva');
      await component.confirmarImpugnacion();

      expect(servicio.impugnarPregunta$).toHaveBeenCalledWith(5, 7, false, '');
    });

    it('mantener llama una sola vez y no recarga el examen, que puede tener cambios sin guardar', async () => {
      const primero = component.mantenerPregunta(7);
      const segundo = component.mantenerPregunta(7);
      await Promise.all([primero, segundo]);

      expect(servicio.mantenerPregunta$).toHaveBeenCalledTimes(1);
      expect(servicio.mantenerPregunta$).toHaveBeenCalledWith(5, 7);
      expect((component as any).loadExamen).not.toHaveBeenCalled();
      expect(servicio.getImpugnaciones$).toHaveBeenCalledTimes(1);
      expect(component.preguntaEnProceso()).toBeNull();
    });
  });
});
