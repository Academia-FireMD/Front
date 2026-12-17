import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { TestService } from '../../../services/test.service';
import { SeguridadAlResponder } from '../../../shared/models/pregunta.model';
import { TestStatus } from '../../../shared/models/test.model';
import { COMMON_TEST_PROVIDERS, createMockTest } from '../../../testing';
import { TestStatsComponent } from './test-stats.component';

const statsSeguros = () => ({
  seguridad: {
    [SeguridadAlResponder.CIEN_POR_CIENTO]: {
      correctas: 2,
      incorrectas: 1,
      noRespondidas: 0,
    },
    [SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO]: {
      correctas: 0,
      incorrectas: 0,
      noRespondidas: 0,
    },
    [SeguridadAlResponder.CINCUENTA_POR_CIENTO]: {
      correctas: 0,
      incorrectas: 0,
      noRespondidas: 0,
    },
    [SeguridadAlResponder.CERO_POR_CIENTO]: {
      correctas: 0,
      incorrectas: 0,
      noRespondidas: 0,
    },
  },
});

describe('TestStatsComponent', () => {
  let component: TestStatsComponent;
  let fixture: ComponentFixture<TestStatsComponent>;
  let testServiceMock: {
    getTestById: jest.Mock;
    getStats: jest.Mock;
    repetirTest: jest.Mock;
    otraTandaConMismosAjustes: jest.Mock;
  };
  let activatedRoute: any;

  afterEach(() => TestBed.resetTestingModule());

  const buildTest = (overrides: Record<string, any> = {}) =>
    createMockTest({
      id: 5,
      status: TestStatus.FINALIZADO,
      puedeRepetir: true,
      puedeOtraTanda: true,
      ...overrides,
    });

  const setup = async (
    test: any = buildTest(),
    routeData: Record<string, any> = { expectedRole: 'ALUMNO' },
  ) => {
    testServiceMock = {
      getTestById: jest.fn(() => of(test)),
      getStats: jest.fn(() => of(statsSeguros())),
      repetirTest: jest.fn(() => of({ id: 99 })),
      otraTandaConMismosAjustes: jest.fn(() => of({ id: 100 })),
    };
    await TestBed.configureTestingModule({
      declarations: [TestStatsComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        { provide: TestService, useValue: testServiceMock },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    activatedRoute = TestBed.inject(ActivatedRoute);
    activatedRoute.snapshot.paramMap.get.mockReturnValue('5');
    activatedRoute.snapshot.queryParamMap.get.mockReturnValue(null);
    activatedRoute.snapshot.data = routeData;
    fixture = TestBed.createComponent(TestStatsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    fixture.detectChanges();
  };

  it('should create', async () => {
    await setup();
    expect(component).toBeTruthy();
  });

  it('muestra Repetir test y la acción secundaria cuando hay ajustes', async () => {
    await setup();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-testid="repetir-test"]')).not.toBeNull();
    expect(
      root.querySelector('[data-testid="otra-tanda-mismos-ajustes"]'),
    ).not.toBeNull();
  });

  it('repetirTest crea un intento exacto y navega al test nuevo', async () => {
    await setup();
    const router = TestBed.inject(Router) as any;
    await component.repetirTest();

    expect(testServiceMock.repetirTest).toHaveBeenCalledWith(5, {
      alcance: 'exacto',
    });
    expect(router.navigate).toHaveBeenCalledWith([
      '/app/test/alumno/realizar-test/99',
    ]);
  });

  it('otraTandaConMismosAjustes pide una tanda nueva y navega', async () => {
    await setup();
    const router = TestBed.inject(Router) as any;
    await component.otraTandaConMismosAjustes();

    expect(testServiceMock.otraTandaConMismosAjustes).toHaveBeenCalledWith(5);
    expect(router.navigate).toHaveBeenCalledWith([
      '/app/test/alumno/realizar-test/100',
    ]);
  });

  it('oculta la nueva tanda si el intento no tiene ajustes guardados', async () => {
    await setup(buildTest({ puedeOtraTanda: false }));
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-testid="repetir-test"]')).not.toBeNull();
    expect(
      root.querySelector('[data-testid="otra-tanda-mismos-ajustes"]'),
    ).toBeNull();
  });

  it('oculta la repetición en la vista admin y en exámenes', async () => {
    await setup(buildTest(), { expectedRole: 'ADMIN' });
    expect(component.puedeRepetirTest(buildTest())).toBe(false);
    expect(
      fixture.nativeElement.querySelector('[data-testid="repetir-test"]'),
    ).toBeNull();
  });

  it('no permite repetir exámenes ni intentos con duración', async () => {
    await setup(buildTest({ duration: 30 }));
    expect(component.puedeRepetirTest(buildTest({ duration: 30 }))).toBe(false);
    expect(component.puedeOtraTanda(buildTest({ duration: 30 }))).toBe(false);
  });
});
