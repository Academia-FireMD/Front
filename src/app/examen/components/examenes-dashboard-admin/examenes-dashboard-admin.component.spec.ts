import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Router } from '@angular/router';
import { COMMON_TEST_PROVIDERS } from '../../../testing';

import { ExamenesDashboardAdminComponent } from './examenes-dashboard-admin.component';

describe('ExamenesDashboardAdminComponent', () => {
  let component: ExamenesDashboardAdminComponent;
  let fixture: ComponentFixture<ExamenesDashboardAdminComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ExamenesDashboardAdminComponent],
      providers: [...COMMON_TEST_PROVIDERS],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(ExamenesDashboardAdminComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('envía los exámenes de campaña CPBA a la ficha del simulacro', () => {
    const router = TestBed.inject(Router);
    (router.navigate as jest.Mock).mockClear();
    component.expectedRole = 'ALUMNO';
    const item = {
      id: 88,
      titulo: 'Simulacro CPBA',
      woocommerceSku: 'CPBA-SIMULACRO-GRATIS-2026',
      cpba: {
        apertura: '2026-12-28T06:00:00.000Z',
        cierre: '2026-12-30T20:00:00.000Z',
        estado: 'ESPERA',
      },
    } as any;

    expect(component.esCampanaCpbaItem(item)).toBe(true);
    expect(component.getEstadoCampanaItem(item)).toBe('En espera');
    expect(component.getEtiquetaAccionCampana(item)).toBe('Abrir');

    component.onItemClick(item);

    expect(router.navigate).toHaveBeenCalledWith([
      '/simulacros/realizar-simulacro',
      88,
    ]);
  });

  it('identifica también el SKU CPBA aunque el listado no traiga cpba', () => {
    const item = {
      id: 88,
      titulo: 'Simulacro CPBA',
      woocommerceSku: 'CPBA-SIMULACRO-GRATIS-2026',
    } as any;
    expect(component.esCampanaCpbaItem(item)).toBe(true);
    expect(component.getEtiquetaAccionCampana(item)).toBe('Abrir');
  });
});
