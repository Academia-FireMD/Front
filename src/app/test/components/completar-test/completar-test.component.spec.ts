import { NO_ERRORS_SCHEMA } from '@angular/core';
import {
  ComponentFixture,
  TestBed,
  fakeAsync,
  tick,
  flushMicrotasks,
} from '@angular/core/testing';
import {
  Observable,
  firstValueFrom,
  of,
  switchMap,
  throwError,
  timer,
} from 'rxjs';
import {
  RegistrarRespuestaDto,
  TestService,
} from '../../../services/test.service';
import { SeguridadAlResponder } from '../../../shared/models/pregunta.model';
import { EstadoPregunta, Respuesta } from '../../../shared/models/test.model';
import {
  COMMON_TEST_PROVIDERS,
  createMockRespuesta,
  createMockTest,
} from '../../../testing';
import { CompletarTestComponent } from './completar-test.component';

function buildTestServiceMock(
  overrides: Partial<Record<keyof TestService, jest.Mock>> = {},
) {
  return {
    getTestById: jest.fn(() => of(createMockTest())),
    actualizarProgresoTest: jest.fn<
      Observable<Respuesta>,
      [RegistrarRespuestaDto]
    >(() =>
      of({ ...createMockRespuesta(), pregunta: { respuestaCorrectaIndex: 0 } }),
    ),
    finalizarTest: jest.fn(() => of({})),
    sendFeedback: jest.fn(() => of({})),
    ...overrides,
  };
}

describe('CompletarTestComponent — integration', () => {
  let component: CompletarTestComponent;
  let fixture: ComponentFixture<CompletarTestComponent>;
  let testServiceMock: ReturnType<typeof buildTestServiceMock>;

  beforeEach(async () => {
    testServiceMock = buildTestServiceMock();

    await TestBed.configureTestingModule({
      declarations: [CompletarTestComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        { provide: TestService, useValue: testServiceMock },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(CompletarTestComponent);
    component = fixture.componentInstance;
  });

  it('debería crearse correctamente', () => {
    expect(component).toBeTruthy();
  });

  describe('Simulacro del Librillo', () => {
    beforeEach(() => {
      component.embedded = true;
      component.testId = 123;
      component.origenLibrillo = {
        temaId: 47,
        modo: 'simulacro',
        alcance: 'tema',
      };
    });

    it('permite cambiar la respuesta y oculta corrección y referencia sin cronómetro', async () => {
      const test = createMockTest();
      const pregunta = test.preguntas[0];
      testServiceMock.getTestById.mockReturnValue(of(test));
      testServiceMock.actualizarProgresoTest.mockImplementation(
        ({ respuestaDada }) =>
          of({
            ...createMockRespuesta(),
            preguntaId: pregunta.id,
            respuestaDada: respuestaDada ?? -1,
            estado:
              respuestaDada == null
                ? EstadoPregunta.NO_RESPONDIDA
                : EstadoPregunta.RESPONDIDA,
          }),
      );
      component.referenciasLibrillo = [
        { id: 9, pagina: 3, preguntaId: pregunta.id },
      ];
      fixture.detectChanges();
      await fixture.whenStable();

      component.updateSecurity(SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO);
      component.toggleCandidata(1);
      await component.processAnswer(1);
      await component.processAnswer(2);

      expect(testServiceMock.actualizarProgresoTest).toHaveBeenLastCalledWith(
        expect.objectContaining({
          respuestaDada: 2,
          seguridad: SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
          respuestasCandidatas: [1],
        }),
      );
      expect(component.showSolution()).toBe(false);
      expect(
        component.respuestaCorrecta(pregunta, pregunta.respuestaCorrectaIndex),
      ).toBe(false);
      expect(component.referenciaPregunta(pregunta.id)).toBeUndefined();
    });

    it('cierra una sola vez al vencer el plazo y emite el resultado embebido', async () => {
      const terminado = firstValueFrom(component.finalizado);
      testServiceMock.getTestById.mockReturnValue(
        of({
          ...createMockTest(),
          duration: 1,
          endsAt: new Date(Date.now() + 250),
        }),
      );
      fixture.detectChanges();
      expect(testServiceMock.finalizarTest).not.toHaveBeenCalled();
      await expect(terminado).resolves.toEqual({ testId: 123 });
      await component.finalizarTest();
      expect(testServiceMock.finalizarTest).toHaveBeenCalledTimes(1);
      expect(component.router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('Carga del test', () => {
    it('carga el test por @Input testId en ngOnInit', async () => {
      component.testId = 123;
      fixture.detectChanges();
      await fixture.whenStable();

      expect(testServiceMock.getTestById).toHaveBeenCalledWith(123);
      expect(component.lastLoadedTest).toBeDefined();
      expect(component.lastLoadedTest.preguntas).toHaveLength(3);
    });

    it('inicia en la primera pregunta (indicePregunta = 0)', async () => {
      component.testId = 123;
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.indicePregunta()).toBe(0);
    });
  });

  describe('Responder preguntas', () => {
    beforeEach(fakeAsync(() => {
      component.testId = 123;
      fixture.detectChanges();
      tick(200);
    }));

    it('clickedAnswer llama a actualizarProgresoTest con los datos correctos', fakeAsync(() => {
      component.clickedAnswer(0);
      tick(200);

      expect(testServiceMock.actualizarProgresoTest).toHaveBeenCalledWith(
        expect.objectContaining({
          testId: 123,
          preguntaId: component.lastLoadedTest.preguntas[0].id,
          respuestaDada: 0,
          indicePregunta: 0,
        }),
      );
    }));

    it('clickedAnswer en pregunta ya respondida NO llama al servicio de nuevo (idempotencia)', fakeAsync(() => {
      component.lastLoadedTest.respuestas = [
        createMockRespuesta({
          indicePregunta: 0,
          estado: EstadoPregunta.RESPONDIDA,
          respuestaDada: 0,
        }),
      ];

      component.clickedAnswer(1);
      tick(200);

      expect(testServiceMock.actualizarProgresoTest).not.toHaveBeenCalled();
    }));

    it('processAnswer en modo omitir llama a actualizarProgresoTest con omitida: true', fakeAsync(() => {
      component.processAnswer(undefined, 'omitir');
      tick(200);

      expect(testServiceMock.actualizarProgresoTest).toHaveBeenCalledWith(
        expect.objectContaining({ omitida: true }),
      );
    }));

    it('comunicating es false después de procesar la respuesta', async () => {
      component.clickedAnswer(0);
      await fixture.whenStable();

      expect(component.comunicating).toBe(false);
    });

    it('error de servicio: comunicating vuelve a false (no se bloquea la UI)', fakeAsync(() => {
      // mockImplementation (sync throw) keeps the error entirely within processAnswer's
      // try/catch/finally — no ZoneAwarePromise rejection, no Zone.js scheduler corruption.
      testServiceMock.actualizarProgresoTest.mockImplementation(() => {
        throw new Error('Server error');
      });

      component.clickedAnswer(0);
      // The entire processAnswer runs synchronously (throw before first await),
      // so comunicating is already false without tick().
      tick(0);

      expect(component.comunicating).toBe(false);
    }));
  });

  describe('Navegación entre preguntas', () => {
    beforeEach(fakeAsync(() => {
      component.testId = 123;
      fixture.detectChanges();
      tick(200);
    }));

    it('atras() decrementa el indicePregunta', () => {
      component.indicePregunta.set(1);
      component.atras();
      expect(component.indicePregunta()).toBe(0);
    });

    it('adelante() incrementa el indicePregunta', () => {
      component.adelante();
      expect(component.indicePregunta()).toBe(1);
    });
  });

  describe('Finalizar test', () => {
    beforeEach(fakeAsync(() => {
      component.testId = 123;
      fixture.detectChanges();
      tick(200);
    }));

    it('finalizarTest llama a testService.finalizarTest y navega a stats', async () => {
      const routerSpy = (component as any).router;

      await component.finalizarTest();

      expect(testServiceMock.finalizarTest).toHaveBeenCalledWith(123);
      expect(routerSpy.navigate).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('stats-test')]),
        { queryParams: undefined },
      );
    });

    it('finalizarTest de un desafío (salaDueloCodigo) navega a la clasificación del duelo', async () => {
      const routerSpy = (component as any).router;
      testServiceMock.finalizarTest.mockReturnValueOnce(
        of({ salaDueloCodigo: 'BATALLA-X7K2' }),
      );

      await component.finalizarTest();

      expect(routerSpy.navigate).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.stringContaining('duelo/ranking/BATALLA-X7K2'),
        ]),
      );
    });
  });

  describe('Entrega sin Librillo (comportamiento de producción)', () => {
    beforeEach(fakeAsync(() => {
      component.testId = 123;
      fixture.detectChanges();
      tick(200);
    }));

    // El CPBA se entrega al agotarse el tiempo aunque haya una respuesta en curso.
    it('entrega el test aunque se esté guardando una respuesta', async () => {
      (component as any).isProcessingAnswer = true;

      await component.finalizarTest();

      expect(testServiceMock.finalizarTest).toHaveBeenCalledWith(123);
    });

    it('propaga el fallo de entrega a quien la pidió', async () => {
      testServiceMock.finalizarTest.mockReturnValueOnce(
        throwError(() => new Error('sin red')),
      );

      await expect(component.finalizarTest()).rejects.toThrow('sin red');
    });
  });

  describe('Vista previa y modo ver respuestas', () => {
    it('en vistaPrevia=true, respuestaCorrecta() devuelve true sin answer registrado', async () => {
      component.testId = 123;
      fixture.detectChanges();
      await fixture.whenStable();
      // Set AFTER whenStable so loadRouteData() does not override it back to false
      component.vistaPrevia = true;

      const pregunta = component.lastLoadedTest.preguntas[0];
      expect(
        component.respuestaCorrecta(pregunta, pregunta.respuestaCorrectaIndex),
      ).toBe(true);
    });

    it('en modoVerRespuestas=true, respuestaIncorrecta() detecta la respuesta equivocada', async () => {
      component.testId = 123;
      component.modoVerRespuestas = true;
      fixture.detectChanges();
      await fixture.whenStable();

      const pregunta = component.lastLoadedTest.preguntas[0];
      component.lastLoadedTest.respuestas = [
        createMockRespuesta({
          preguntaId: pregunta.id,
          indicePregunta: 0,
          respuestaDada: 1, // wrong (correct is 0)
          esCorrecta: false,
          estado: EstadoPregunta.RESPONDIDA,
        }),
      ];

      expect(component.respuestaIncorrecta(pregunta, 1)).toBe(true);
      expect(
        component.respuestaCorrecta(pregunta, pregunta.respuestaCorrectaIndex),
      ).toBe(true);
    });
  });

  describe('candidatas de duda', () => {
    beforeEach(() => {
      component.lastLoadedTest = {
        id: 1,
        preguntas: [
          {
            id: 10,
            respuestas: ['A', 'B', 'C', 'D'],
            respuestaCorrectaIndex: 0,
          } as any,
        ],
        respuestas: [],
      } as any;
      component.indicePregunta.set(0);
      component.candidatasPorPregunta.set([]);
    });

    it('maxCandidatas devuelve 3 con seguridad 50% (Dudo entre 3)', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.CINCUENTA_POR_CIENTO,
      );
      expect(component.maxCandidatas()).toBe(3);
    });

    it('maxCandidatas devuelve 2 con seguridad 75% (Dudo entre 2)', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      expect(component.maxCandidatas()).toBe(2);
    });

    it('maxCandidatas devuelve 0 con seguridad 100%', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.CIEN_POR_CIENTO,
      );
      expect(component.maxCandidatas()).toBe(0);
    });

    it('toggleCandidata marca índice cuando cabe', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.toggleCandidata(1);
      expect(component.candidatasPorPregunta()).toEqual([1]);
    });

    it('toggleCandidata desmarca si ya está marcado', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.candidatasPorPregunta.set([0, 1]);
      component.toggleCandidata(1);
      expect(component.candidatasPorPregunta()).toEqual([0]);
    });

    it('toggleCandidata descarta la más antigua cuando excede el máximo (75%, cap 2)', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.candidatasPorPregunta.set([0, 1]);
      component.toggleCandidata(2);
      expect(component.candidatasPorPregunta()).toEqual([1, 2]);
    });

    it('updateSecurity a 100% limpia candidatas y cierra el modo', () => {
      component.candidatasPorPregunta.set([0, 1]);
      component.modoSeleccionCandidatas.set(true);
      component.updateSecurity(SeguridadAlResponder.CIEN_POR_CIENTO);
      expect(component.candidatasPorPregunta()).toEqual([]);
      expect(component.modoSeleccionCandidatas()).toBe(false);
    });

    it('updateSecurity a 75% NO abre el modo automáticamente (activación manual)', () => {
      component.updateSecurity(SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO);
      expect(component.modoSeleccionCandidatas()).toBe(false);
      expect(component.maxCandidatas()).toBe(2);
    });

    it('abrirSeleccionCandidatas activa el modo cuando hay cap > 0', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.modoSeleccionCandidatas.set(false);
      component.abrirSeleccionCandidatas();
      expect(component.modoSeleccionCandidatas()).toBe(true);
    });

    it('abrirSeleccionCandidatas no abre si seguridad es 100%', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.CIEN_POR_CIENTO,
      );
      component.abrirSeleccionCandidatas();
      expect(component.modoSeleccionCandidatas()).toBe(false);
    });

    it('updateSecurity de 50% (cap 3) a 75% (cap 2) recorta candidatas a 2', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.CINCUENTA_POR_CIENTO,
      );
      component.candidatasPorPregunta.set([0, 1, 2]);
      component.updateSecurity(SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO);
      expect(component.candidatasPorPregunta().length).toBe(2);
    });

    it('updateSecurity de 75% a 50% permite añadir una tercera candidata', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.candidatasPorPregunta.set([0, 2]);
      component.updateSecurity(SeguridadAlResponder.CINCUENTA_POR_CIENTO);
      expect(component.candidatasPorPregunta()).toEqual([0, 2]);
      expect(component.maxCandidatas()).toBe(3);
    });

    it('esCandidata devuelve true para todas cuando seguridad no es intermedia', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.CIEN_POR_CIENTO,
      );
      expect(component.esCandidata(0)).toBe(true);
      expect(component.esCandidata(3)).toBe(true);
    });

    it('handleRespuestaClick en modo selección togglea candidata y no llama a clickedAnswer', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.modoSeleccionCandidatas.set(true);
      const spy = jest.spyOn(component, 'clickedAnswer');
      component.handleRespuestaClick(2);
      expect(component.candidatasPorPregunta()).toEqual([2]);
      expect(spy).not.toHaveBeenCalled();
    });

    it('handleRespuestaClick NO cierra el modo al alcanzar el cap (requiere "Listo" explícito)', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.modoSeleccionCandidatas.set(true);
      component.handleRespuestaClick(0);
      component.handleRespuestaClick(2);
      expect(component.candidatasPorPregunta()).toEqual([0, 2]);
      expect(component.modoSeleccionCandidatas()).toBe(true);
    });

    it('terminarSeleccionCandidatas cierra el modo manualmente', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.modoSeleccionCandidatas.set(true);
      component.terminarSeleccionCandidatas();
      expect(component.modoSeleccionCandidatas()).toBe(false);
    });

    it('handleRespuestaClick fuera de modo llama a clickedAnswer', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.modoSeleccionCandidatas.set(false);
      const spy = jest
        .spyOn(component, 'clickedAnswer')
        .mockImplementation(() => {});
      component.handleRespuestaClick(1);
      expect(spy).toHaveBeenCalledWith(1);
    });

    it('handleRespuestaClick fuera de modo NO modifica candidatas aunque la respuesta elegida no esté entre ellas', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.candidatasPorPregunta.set([0, 2]);
      component.modoSeleccionCandidatas.set(false);
      jest.spyOn(component, 'clickedAnswer').mockImplementation(() => {});
      component.handleRespuestaClick(1);
      expect(component.candidatasPorPregunta()).toEqual([0, 2]);
    });

    it('reabrirSeleccionCandidatas activa el modo cuando hay cap > 0', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.modoSeleccionCandidatas.set(false);
      component.reabrirSeleccionCandidatas();
      expect(component.modoSeleccionCandidatas()).toBe(true);
    });

    it('reabrirSeleccionCandidatas no hace nada cuando cap es 0', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.CIEN_POR_CIENTO,
      );
      component.modoSeleccionCandidatas.set(false);
      component.reabrirSeleccionCandidatas();
      expect(component.modoSeleccionCandidatas()).toBe(false);
    });

    it('navegar a otra pregunta limpia candidatas del signal (no leak)', () => {
      component.seguroDeLaPregunta.setValue(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
      component.candidatasPorPregunta.set([2, 3]);
      component.modoSeleccionCandidatas.set(true);
      // Simular navegación
      (component as any).sincronizarEstadoPregunta(1);
      expect(component.candidatasPorPregunta()).toEqual([]);
      expect(component.modoSeleccionCandidatas()).toBe(false);
    });

    it('sincronizarEstadoPregunta restaura candidatas desde la respuesta en BD', () => {
      // Simulamos una respuesta guardada en BD (drafts o reales)
      component.lastLoadedTest = {
        id: 1,
        preguntas: [
          {
            id: 10,
            respuestas: ['A', 'B', 'C', 'D'],
            respuestaCorrectaIndex: 0,
          } as any,
          {
            id: 11,
            respuestas: ['A', 'B', 'C', 'D'],
            respuestaCorrectaIndex: 0,
          } as any,
        ],
        respuestas: [
          {
            indicePregunta: 0,
            preguntaId: 10,
            seguridad: SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
            respuestasCandidatas: [2, 3],
            estado: 'NO_RESPONDIDA',
            respuestaDada: null,
          } as any,
        ],
      } as any;

      (component as any).sincronizarEstadoPregunta(1);
      expect(component.candidatasPorPregunta()).toEqual([]);
      expect(component.seguroDeLaPregunta.value).toBe(
        SeguridadAlResponder.CIEN_POR_CIENTO,
      );

      (component as any).sincronizarEstadoPregunta(0);
      expect(component.candidatasPorPregunta()).toEqual([2, 3]);
      expect(component.seguroDeLaPregunta.value).toBe(
        SeguridadAlResponder.SETENTA_Y_CINCO_POR_CIENTO,
      );
    });
  });

  describe('Impugnar pregunta durante el examen', () => {
    let impugnar: jest.Mock;
    let toast: { success: jest.Mock; error: jest.Mock };

    beforeEach(fakeAsync(() => {
      component.testId = 123;
      fixture.detectChanges();
      tick(200);
      impugnar = jest.fn(() => of({ estado: 'PENDIENTE' }));
      (component as any).examenesService = {
        impugnarPreguntaDesdeTest$: impugnar,
      };
      toast = (component as any).toast;
      toast.success.mockClear();
      toast.error.mockClear();
      testServiceMock.getTestById.mockClear();
      component.displayImpugnacionDialog = true;
      component.motivoImpugnacion.setValue('La respuesta está mal planteada');
    }));

    it('avisa a los profesores sin recargar el test', async () => {
      await component.submitImpugnacion();

      expect(impugnar).toHaveBeenCalledWith(
        123,
        component.lastLoadedTest.preguntas[0].id,
        'La respuesta está mal planteada',
      );
      expect(toast.success).toHaveBeenCalledWith(
        'Hemos avisado a los profesores. Si la anulan, tu nota se corrige sola.',
      );
      expect(testServiceMock.getTestById).not.toHaveBeenCalled();
      expect(component.displayImpugnacionDialog).toBe(false);
    });

    it('muestra el error del servidor y deja el diálogo abierto', async () => {
      impugnar.mockReturnValue(
        throwError(() => ({
          error: { message: 'Ya has impugnado esta pregunta' },
        })),
      );

      await component.submitImpugnacion();

      expect(toast.error).toHaveBeenCalledWith(
        'Ya has impugnado esta pregunta',
      );
      expect(component.displayImpugnacionDialog).toBe(true);
      expect(component.enviandoImpugnacion).toBe(false);
    });

    it('no envía dos veces mientras está en curso', async () => {
      const primero = component.submitImpugnacion();
      const segundo = component.submitImpugnacion();
      await Promise.all([primero, segundo]);

      expect(impugnar).toHaveBeenCalledTimes(1);
    });
  });
});
