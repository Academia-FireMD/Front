import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ExamenesService } from '../../../examen/servicios/examen.service';
import { TestService } from '../../../services/test.service';
import { COMMON_TEST_PROVIDERS, createMockTest } from '../../../testing';
import { CompletarTestSimulacroComponent } from './completar-test-simulacro.component';

describe('CompletarTestSimulacroComponent — integration', () => {
  let component: CompletarTestSimulacroComponent;
  let fixture: ComponentFixture<CompletarTestSimulacroComponent>;
  let testServiceMock: { getTestById: jest.Mock };
  let examenServiceMock: { getSimulacroById$: jest.Mock };
  let routerMock: { navigate: jest.Mock };
  let toastrMock: { error: jest.Mock; success: jest.Mock };
  let activatedRouteMock: { params: unknown };

  function buildComponent(
    params: { idExamen?: string; idTest?: string } = {
      idExamen: '5',
      idTest: '42',
    },
  ) {
    activatedRouteMock = { params: of(params) };

    testServiceMock = {
      getTestById: jest.fn(() =>
        of(createMockTest({ id: Number(params.idTest ?? 42) })),
      ),
    };
    examenServiceMock = {
      getSimulacroById$: jest.fn(() => of(null)),
    };

    return TestBed.configureTestingModule({
      declarations: [CompletarTestSimulacroComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        { provide: TestService, useValue: testServiceMock },
        { provide: ExamenesService, useValue: examenServiceMock },
        { provide: ActivatedRoute, useValue: activatedRouteMock },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  }

  it('debería crearse correctamente', async () => {
    await buildComponent();
    fixture = TestBed.createComponent(CompletarTestSimulacroComponent);
    component = fixture.componentInstance;
    expect(component).toBeTruthy();
  });

  describe('Carga desde parámetros de ruta', () => {
    beforeEach(async () => {
      await buildComponent({ idExamen: '5', idTest: '42' });
      fixture = TestBed.createComponent(CompletarTestSimulacroComponent);
      component = fixture.componentInstance;
      routerMock = (component as any).router;
      toastrMock = (component as any).toastr;
      fixture.detectChanges();
      // Give async ngOnInit time to complete
      await new Promise((r) => setTimeout(r, 50));
    });

    it('asigna idExamen e idTest correctamente desde los params', () => {
      expect(component.idExamen).toBe(5);
      expect(component.idTest).toBe(42);
    });

    it('llama a getTestById con el idTest correcto', () => {
      expect(testServiceMock.getTestById).toHaveBeenCalledWith(42);
    });

    it('loading es false después de cargar exitosamente', () => {
      expect(component.loading).toBe(false);
      expect(component.error).toBe(false);
    });
  });

  describe('Parámetros inválidos', () => {
    it('error=true y toast.error cuando faltan parámetros de ruta', async () => {
      await buildComponent({ idExamen: undefined, idTest: undefined });
      fixture = TestBed.createComponent(CompletarTestSimulacroComponent);
      component = fixture.componentInstance;
      toastrMock = (component as any).toastr;
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 50));

      expect(component.error).toBe(true);
      expect(component.loading).toBe(false);
      expect(toastrMock.error).toHaveBeenCalled();
    });

    it('error=true cuando getTestById falla', async () => {
      await buildComponent({ idExamen: '5', idTest: '42' });
      // Override to throw
      (TestBed.inject(TestService) as any).getTestById = jest.fn(() =>
        throwError(() => new Error('Not found')),
      );

      fixture = TestBed.createComponent(CompletarTestSimulacroComponent);
      component = fixture.componentInstance;
      toastrMock = (component as any).toastr;
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 50));

      expect(component.error).toBe(true);
      expect(component.loading).toBe(false);
      expect(toastrMock.error).toHaveBeenCalled();
    });
  });

  describe('Completar simulacro', () => {
    beforeEach(async () => {
      await buildComponent({ idExamen: '5', idTest: '42' });
      fixture = TestBed.createComponent(CompletarTestSimulacroComponent);
      component = fixture.componentInstance;
      routerMock = (component as any).router;
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 50));
    });

    it('onTestCompleted() navega a la ruta de resultados con los IDs correctos', () => {
      component.onTestCompleted({});

      expect(routerMock.navigate).toHaveBeenCalledWith([
        '/simulacros/resultado',
        5,
        42,
      ]);
    });
  });

  describe('Campaña CPBA', () => {
    const apertura = '2026-12-28T06:00:00.000Z';
    const cierre = '2026-12-30T20:00:00.000Z';

    async function crearConCpba(cpba: Record<string, unknown>) {
      jest.clearAllMocks();
      await buildComponent({ idExamen: '5', idTest: '42' });
      examenServiceMock.getSimulacroById$.mockReturnValue(
        of({ id: 5, cpba: { apertura, cierre, ...cpba } }),
      );
      fixture = TestBed.createComponent(CompletarTestSimulacroComponent);
      component = fixture.componentInstance;
      routerMock = (component as any).router;
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 50));
      fixture.detectChanges();
    }

    it('permite el examen EN_CURSO con el testId correcto y pasa la fecha límite', async () => {
      await crearConCpba({
        estado: 'EN_CURSO',
        testId: 42,
        fin: new Date(Date.now() + 25 * 60_000).toISOString(),
      });

      expect(component.esCampanaCpba).toBe(true);
      expect(component.bloqueoCampana).toBe(false);
      expect(component.campanaCpba?.fin).toBeTruthy();
      expect(
        fixture.nativeElement.querySelector('app-completar-test'),
      ).toBeTruthy();
    });

    it('bloquea el test en DISPONIBLE y muestra el estado bloqueado', async () => {
      await crearConCpba({ estado: 'DISPONIBLE' });

      expect(component.esCampanaCpba).toBe(false);
      expect(component.bloqueoCampana).toBe(true);
      expect(component.mensajeBloqueoCampana).toContain('ficha del examen');
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="cpba-completar-bloqueado"]',
        ),
      ).toBeTruthy();
      expect(
        fixture.nativeElement.querySelector('app-completar-test'),
      ).toBeNull();
    });

    it('bloquea el test si el intento no es el activo de la campaña', async () => {
      await crearConCpba({
        estado: 'EN_CURSO',
        testId: 99,
        fin: new Date(Date.now() + 25 * 60_000).toISOString(),
      });

      expect(component.esCampanaCpba).toBe(false);
      expect(component.bloqueoCampana).toBe(true);
    });

    it('bloquea el test si la campaña está ENTREGADO antes del cierre', async () => {
      await crearConCpba({
        estado: 'ENTREGADO',
        testId: 42,
        cierre: new Date(Date.now() + 2 * 24 * 60 * 60_000).toISOString(),
      });

      expect(component.bloqueoCampana).toBe(true);
      component.verResultadosCampana();
      expect(routerMock.navigate).not.toHaveBeenCalled();
    });

    it('RESULTADOS permite abrir la pantalla de resultados', async () => {
      await crearConCpba({ estado: 'RESULTADOS', testId: 42 });

      component.verResultadosCampana();

      expect(routerMock.navigate).toHaveBeenCalledWith([
        '/simulacros/resultado',
        5,
        42,
      ]);
    });

    it('al completar el intento de campaña navega a la ficha (no a resultados)', async () => {
      await crearConCpba({
        estado: 'EN_CURSO',
        testId: 42,
        fin: new Date(Date.now() + 25 * 60_000).toISOString(),
      });

      component.onTestCompleted({});

      expect(routerMock.navigate).toHaveBeenCalledWith([
        '/simulacros/realizar-simulacro',
        5,
      ]);
    });
  });
});
