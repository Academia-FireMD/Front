import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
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
});
