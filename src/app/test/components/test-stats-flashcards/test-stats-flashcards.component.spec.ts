import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { FlashcardDataService } from '../../../services/flashcards.service';
import { EstadoFlashcard } from '../../../shared/models/flashcard.model';
import { TestStatus } from '../../../shared/models/test.model';
import {
  COMMON_TEST_PROVIDERS,
  createMockFlashcardTest,
} from '../../../testing';
import { TestStatsFlashcardsComponent } from './test-stats-flashcards.component';

const stats = {
  estado: {
    [EstadoFlashcard.BIEN]: { count: 2 },
    [EstadoFlashcard.MAL]: { count: 1 },
    [EstadoFlashcard.REVISAR]: { count: 3 },
  },
};

const emptyStats = {
  estado: {
    [EstadoFlashcard.BIEN]: { count: 0 },
    [EstadoFlashcard.MAL]: { count: 0 },
    [EstadoFlashcard.REVISAR]: { count: 0 },
  },
};

describe('TestStatsFlashcardsComponent', () => {
  let component: TestStatsFlashcardsComponent;
  let fixture: ComponentFixture<TestStatsFlashcardsComponent>;
  let flashcardServiceMock: {
    getTestById: jest.Mock;
    getStats: jest.Mock;
    repetirTest: jest.Mock;
    otraTandaConMismosAjustes: jest.Mock;
  };
  let activatedRoute: any;

  afterEach(() => TestBed.resetTestingModule());

  const buildFlashcardTest = (overrides: Record<string, any> = {}) =>
    createMockFlashcardTest(3, {
      id: 5,
      status: TestStatus.FINALIZADO,
      puedeRepetir: true,
      puedeOtraTanda: true,
      ...overrides,
    });

  const setup = async (
    test: any = buildFlashcardTest(),
    statsData: any = stats,
    routeData: Record<string, any> = { expectedRole: 'ALUMNO' },
  ) => {
    flashcardServiceMock = {
      getTestById: jest.fn(() => of(test)),
      getStats: jest.fn(() => of(statsData)),
      repetirTest: jest.fn(() => of({ id: 88 })),
      otraTandaConMismosAjustes: jest.fn(() => of({ id: 89 })),
    };
    await TestBed.configureTestingModule({
      declarations: [TestStatsFlashcardsComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        { provide: FlashcardDataService, useValue: flashcardServiceMock },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    activatedRoute = TestBed.inject(ActivatedRoute);
    activatedRoute.snapshot.paramMap.get.mockReturnValue('5');
    activatedRoute.snapshot.queryParamMap.get.mockReturnValue(null);
    activatedRoute.snapshot.data = routeData;
    fixture = TestBed.createComponent(TestStatsFlashcardsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    fixture.detectChanges();
  };

  it('should create', async () => {
    await setup();
    expect(component).toBeTruthy();
  });

  it('calcula los totales y las opciones del splitbutton', async () => {
    await setup();
    expect(component.getTotalRepetible(stats)).toBe(6);
    const items = component.getRepetirMenuItems(stats);
    fixture.detectChanges();
    expect(component.getRepetirMenuItems(stats)).toBe(items);
    expect(items.map((item) => item.label)).toEqual([
      'Todas (6)',
      'Mal (1)',
      'Repasar (3)',
      'Mal y repasar (4)',
    ]);
    expect(items.every((item) => !item.disabled)).toBe(true);
  });

  it('deshabilita las opciones vacías', async () => {
    await setup(buildFlashcardTest(), emptyStats);
    const items = component.getRepetirMenuItems(emptyStats);
    expect(items.map((item) => item.label)).toEqual([
      'Todas (0)',
      'Mal (0)',
      'Repasar (0)',
      'Mal y repasar (0)',
    ]);
    expect(items.every((item) => item.disabled)).toBe(true);
  });

  it('muestra el splitbutton Repetir bloque y la acción secundaria', async () => {
    await setup();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-testid="repetir-bloque"]')).not.toBeNull();
    expect(
      root.querySelector('[data-testid="otra-tanda-mismos-ajustes"]'),
    ).not.toBeNull();
  });

  it.each(['TODAS', 'MAL', 'REVISAR', 'MAL_Y_REVISAR'] as const)(
    'repetir(%s) pide el intento exacto con ese filtro y navega',
    async (filtro) => {
      await setup();
      const router = TestBed.inject(Router) as any;
      await component.repetir(filtro);

      expect(flashcardServiceMock.repetirTest).toHaveBeenCalledWith(5, {
        alcance: 'exacto',
        filtro,
      });
      expect(router.navigate).toHaveBeenCalledWith([
        '/app/test/alumno/realizar-flash-cards-test/88',
      ]);
    },
  );

  it('otraTandaConMismosAjustes crea una tanda nueva y navega', async () => {
    await setup();
    const router = TestBed.inject(Router) as any;
    await component.otraTandaConMismosAjustes();

    expect(flashcardServiceMock.otraTandaConMismosAjustes).toHaveBeenCalledWith(
      5,
    );
    expect(router.navigate).toHaveBeenCalledWith([
      '/app/test/alumno/realizar-flash-cards-test/89',
    ]);
  });

  it('oculta la nueva tanda si faltan los ajustes guardados', async () => {
    await setup(buildFlashcardTest({ puedeOtraTanda: false }));
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-testid="repetir-bloque"]')).not.toBeNull();
    expect(
      root.querySelector('[data-testid="otra-tanda-mismos-ajustes"]'),
    ).toBeNull();
  });

  it('oculta la repetición en admin', async () => {
    await setup(buildFlashcardTest(), stats, { expectedRole: 'ADMIN' });
    expect(component.puedeRepetirTest(buildFlashcardTest())).toBe(false);
    expect(
      fixture.nativeElement.querySelector('[data-testid="repetir-bloque"]'),
    ).toBeNull();
  });

  it('no permite repetir simulacros del librillo', async () => {
    await setup(
      buildFlashcardTest({
        origenLibrillo: { temaId: 1, modo: 'simulacro', alcance: 'tema' },
      } as any),
    );
    expect(
      component.puedeRepetirTest({
        ...buildFlashcardTest(),
        origenLibrillo: { modo: 'simulacro' },
      } as any),
    ).toBe(false);
  });
});
