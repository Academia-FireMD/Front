import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { of } from 'rxjs';
import { COMMON_TEST_PROVIDERS } from '../../../testing';

import { ResultadoSimulacroComponent } from './resultado-simulacro.component';

describe('ResultadoSimulacroComponent', () => {
  let component: ResultadoSimulacroComponent;
  let fixture: ComponentFixture<ResultadoSimulacroComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [...COMMON_TEST_PROVIDERS],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(ResultadoSimulacroComponent, {
        set: { imports: [], template: '' },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ResultadoSimulacroComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('bloquea los resultados CPBA si aún no ha cerrado el examen', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-12-29T12:00:00.000Z'));
      component.idExamen = 5;
      (component as any).examenService = {};
      component.idTest = 42;
      (component as any).examenService.getSimulacroById$ = jest.fn(() =>
        of({
          id: 5,
          cpba: {
            apertura: '2026-12-28T06:00:00.000Z',
            cierre: '2026-12-30T20:00:00.000Z',
            estado: 'ENTREGADO',
            testId: 42,
          },
        }),
      );

      const permitido = await (component as any).validarCampanaCpbaResultados();

      expect(permitido).toBe(false);
      expect(component.bloqueoCampana).toBe(true);
      expect(component.campanaCpba?.estado).toBe('ENTREGADO');
      expect(component.loading).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('permite los resultados CPBA cuando la campaña está en RESULTADOS', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-12-31T10:00:00.000Z'));
      component.idExamen = 5;
      (component as any).examenService = {};
      component.idTest = 42;
      (component as any).examenService.getSimulacroById$ = jest.fn(() =>
        of({
          id: 5,
          cpba: {
            apertura: '2026-12-28T06:00:00.000Z',
            cierre: '2026-12-30T20:00:00.000Z',
            estado: 'RESULTADOS',
            testId: 42,
          },
        }),
      );

      const permitido = await (component as any).validarCampanaCpbaResultados();

      expect(permitido).toBe(true);
      expect(component.bloqueoCampana).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('las tarjetas usan la penalización del examen, no la del perfil del alumno', () => {
    const seguridad = {
      CIEN_POR_CIENTO: { correctas: 36, incorrectas: 10, noRespondidas: 4 },
    };
    component.examen = { metodoCalificacion: 'A1_E1_4_B0' };

    const [soloSeguras] = component.getCombinedConfidenceAnalysisFromSecurity(
      seguridad,
      50,
    );
    const [individual] = component.getConfidenceAnalysisForResult(seguridad);

    expect(soloSeguras.score).toBeCloseTo(6.7, 2);
    expect(individual.score).toBeCloseTo(6.7, 2);
  });
});
