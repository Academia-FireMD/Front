import { PanelModule } from 'primeng/panel';
import { CommonModule } from '@angular/common';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ExamenesService } from '../../../examen/servicios/examen.service';
import { TestService } from '../../../services/test.service';
import { COMMON_TEST_PROVIDERS, createMockTest } from '../../../testing';
import { CompletarTestComponent } from './completar-test.component';

describe('CompletarTestComponent · campaña CPBA', () => {
  let component: CompletarTestComponent;
  let fixture: ComponentFixture<CompletarTestComponent>;
  let testServiceMock: {
    getTestById: jest.Mock;
    actualizarProgresoTest: jest.Mock;
    finalizarTest: jest.Mock;
  };
  let examenesServiceMock: { getSimulacroById$: jest.Mock };

  beforeEach(async () => {
    testServiceMock = {
      getTestById: jest.fn(() => of(createMockTest({ id: 42 }))),
      actualizarProgresoTest: jest.fn(() => of({})),
      finalizarTest: jest.fn(() => of({})),
    };
    examenesServiceMock = {
      getSimulacroById$: jest.fn(() => of(null)),
    };

    await TestBed.configureTestingModule({
      declarations: [CompletarTestComponent],
      imports: [CommonModule, PanelModule, NoopAnimationsModule],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        { provide: TestService, useValue: testServiceMock },
        { provide: ExamenesService, useValue: examenesServiceMock },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(CompletarTestComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('oculta el aviso engañoso de reintentos y muestra el aviso y cronómetro CPBA', () => {
    component.esCampanaCpba = true;
    component.modoSimulacro = true;
    component.idExamenSimulacro = 5;
    component.fechaLimiteCpba = new Date(
      Date.now() + 30 * 60_000,
    ).toISOString();
    component.lastLoadedTest = createMockTest({
      id: 42,
      duration: 60,
      endsAt: new Date(Date.now() + 30 * 60_000),
    }) as any;

    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="modo-simulacro-mensaje"]',
      ),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="campana-cpba-mensaje"]',
      ),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('[data-testid="cronometro"]')
        ?.textContent,
    ).toMatch(/\d\d:\d\d/);
  });

  it('muestra estado bloqueado si el examen CPBA no está en curso', async () => {
    component.modoSimulacro = true;
    component.idExamenSimulacro = 5;
    component.testId = 42;
    examenesServiceMock.getSimulacroById$.mockReturnValue(
      of({
        id: 5,
        cpba: {
          apertura: '2026-12-28T06:00:00.000Z',
          cierre: '2026-12-30T20:00:00.000Z',
          estado: 'DISPONIBLE',
        },
      }),
    );

    await (component as any).validarCampanaSiProcede();
    fixture.detectChanges();

    expect(component.bloqueoCampana()).toBeTruthy();
    expect(component.esCampanaCpba).toBe(false);
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="cpba-test-bloqueado"]',
      ),
    ).toBeTruthy();
  });

  it('permite el examen cuando la campaña está EN_CURSO con el intento correcto', async () => {
    component.modoSimulacro = true;
    component.idExamenSimulacro = 5;
    component.testId = 42;
    examenesServiceMock.getSimulacroById$.mockReturnValue(
      of({
        id: 5,
        cpba: {
          apertura: '2026-12-28T06:00:00.000Z',
          cierre: '2026-12-30T20:00:00.000Z',
          estado: 'EN_CURSO',
          testId: 42,
          fin: new Date(Date.now() + 20 * 60_000).toISOString(),
        },
      }),
    );

    await (component as any).validarCampanaSiProcede();

    expect(component.bloqueoCampana()).toBeNull();
    expect(component.esCampanaCpba).toBe(true);
    expect(component.tiempoRestanteCampana()).not.toBe('00:00:00');
  });

  it('al agotarse el plazo marca tiempo agotado y finaliza automáticamente', async () => {
    component.esCampanaCpba = true;
    component.modoSimulacro = true;
    component.idExamenSimulacro = 5;
    component.lastLoadedTest = createMockTest({ id: 42 }) as any;
    component.fechaLimiteCpba = new Date(Date.now() - 1_000).toISOString();
    const finalizarSpy = jest
      .spyOn(component, 'finalizarTest')
      .mockResolvedValue(undefined);

    (component as any).iniciarRelojCampana();
    await Promise.resolve();

    expect(component.tiempoAgotadoCampana()).toBe(true);
    expect(component.tiempoRestanteCampana()).toBe('00:00:00');
    expect(finalizarSpy).toHaveBeenCalledTimes(1);
  });

  it('bloquea nuevas respuestas cuando el tiempo de campaña está agotado', async () => {
    component.esCampanaCpba = true;
    component.tiempoAgotadoCampana.set(true);

    await component.processAnswer(0);

    expect(testServiceMock.actualizarProgresoTest).not.toHaveBeenCalled();
  });

  it('al completar en campaña navega a la ficha para mostrar el comprobante', () => {
    component.esCampanaCpba = true;
    component.idExamenSimulacro = 5;
    component.lastLoadedTest = createMockTest({ id: 42 }) as any;

    (component as any).navegarAResultados();

    expect((component as any).router.navigate).toHaveBeenCalledWith([
      '/simulacros/realizar-simulacro',
      5,
    ]);
  });
});
