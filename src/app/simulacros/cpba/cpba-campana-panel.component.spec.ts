import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { CampanaCpba } from '../../examen/models/examen.model';
import { CpbaCampanaPanelComponent } from './cpba-campana-panel.component';

const AHORA = new Date('2026-12-29T12:00:00.000Z').getTime();
const APERTURA = '2026-12-28T06:00:00.000Z';
const CIERRE = '2026-12-30T20:00:00.000Z';

function makeCpba(overrides: Partial<CampanaCpba> = {}): CampanaCpba {
  return {
    apertura: APERTURA,
    cierre: CIERRE,
    estado: 'DISPONIBLE',
    ...overrides,
  };
}

describe('CpbaCampanaPanelComponent', () => {
  let fixture: ComponentFixture<CpbaCampanaPanelComponent>;
  let component: CpbaCampanaPanelComponent;

  async function setup(
    cpba: CampanaCpba,
    inputs: Record<string, unknown> = {},
  ) {
    await TestBed.configureTestingModule({
      imports: [CpbaCampanaPanelComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(CpbaCampanaPanelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('cpba', cpba);
    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(AHORA));
  });

  afterEach(() => {
    fixture?.destroy();
    jest.useRealTimers();
  });

  it('muestra espera con inscripción confirmada y fechas de Madrid', async () => {
    jest.setSystemTime(new Date('2026-12-27T18:00:00Z'));
    await setup(makeCpba({ estado: 'ESPERA' }));
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Inscripción confirmada');
    expect(text).toContain('28 de diciembre de 2026 a las 07:00 (Madrid)');
    expect(text).toContain('30 de diciembre de 2026 a las 21:00 (Madrid)');
    expect(
      fixture.nativeElement.querySelector('[data-testid="cpba-cuenta-atras"]'),
    ).toBeTruthy();
  });

  it('DISPONIBLE ofrece comenzar y avisa del tramo final con tiempo exacto', async () => {
    await setup(makeCpba(), {
      cpba: {
        apertura: APERTURA,
        cierre: new Date(AHORA + 25 * 60_000 + 30_000).toISOString(),
        estado: 'DISPONIBLE',
      },
    });
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Comenzar examen');
    expect(text).toContain('tramo final');
    expect(text).toContain('00:25:30');
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="cpba-aviso-tramo-final"]',
      ),
    ).toBeTruthy();
  });

  it('emite iniciar al pulsar comenzar', async () => {
    await setup(makeCpba());
    const emit = jest.fn();
    component.iniciar.subscribe(emit);
    fixture.nativeElement
      .querySelector('[data-testid="cpba-comenzar-btn"]')!
      .click();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('EN_CURSO ofrece continuar y muestra el fin del intento', async () => {
    await setup(
      makeCpba({
        estado: 'EN_CURSO',
        testId: 77,
        fin: new Date(AHORA + 40 * 60_000).toISOString(),
      }),
    );
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Continuar examen');
    expect(text).toContain('00:40:00');
    expect(text).toContain('Fin de tu intento');
    const emit = jest.fn();
    component.continuar.subscribe(emit);
    fixture.nativeElement
      .querySelector('[data-testid="cpba-continuar-btn"]')!
      .click();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('ENTREGADO antes del cierre muestra comprobante y NO ofrece resultados', async () => {
    await setup(makeCpba({ estado: 'ENTREGADO', testId: 77 }));
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Entrega registrada');
    expect(text).toContain('Referencia: #77');
    expect(text).toContain('Los resultados solo se mostrarán cuando cierre');
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="cpba-ver-resultados-btn"]',
      ),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="cpba-comprobante-entrega"]',
      ),
    ).toBeTruthy();
  });

  it('ENTREGADO tras el cierre permite abrir resultados', async () => {
    jest.setSystemTime(new Date('2026-12-31T10:00:00.000Z'));
    await setup(makeCpba({ estado: 'ENTREGADO', testId: 77 }));
    const emit = jest.fn();
    component.verResultados.subscribe(emit);
    fixture.nativeElement
      .querySelector('[data-testid="cpba-ver-resultados-btn"]')!
      .click();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('RESULTADOS emite verResultados solo con testId', async () => {
    await setup(makeCpba({ estado: 'RESULTADOS', testId: 77 }));
    const emit = jest.fn();
    component.verResultados.subscribe(emit);
    fixture.nativeElement
      .querySelector('[data-testid="cpba-ver-resultados-btn"]')!
      .click();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('SIN_ACCESO anónimo emite iniciarSesion', async () => {
    await setup(makeCpba({ estado: 'SIN_ACCESO' }), { autenticado: false });
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Acceso restringido');
    const emit = jest.fn();
    component.iniciarSesion.subscribe(emit);
    fixture.nativeElement
      .querySelector('[data-testid="cpba-iniciar-sesion-btn"]')!
      .click();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('en modo bloqueada muestra mensaje y botón para volver a la ficha', async () => {
    await setup(makeCpba({ estado: 'ESPERA' }), {
      bloqueada: true,
      mensajeBloqueo: 'Debes acceder desde la ficha.',
    });
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Debes acceder desde la ficha.');
    const emit = jest.fn();
    component.volverFicha.subscribe(emit);
    fixture.nativeElement
      .querySelector('[data-testid="cpba-volver-ficha-btn"]')!
      .click();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('CERRADO no ofrece acciones de inicio ni resultados', async () => {
    await setup(makeCpba({ estado: 'CERRADO', testId: 77 }));
    expect(
      fixture.nativeElement.querySelector('[data-testid="cpba-comenzar-btn"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="cpba-ver-resultados-btn"]',
      ),
    ).toBeNull();
  });

  it('CERRADO sin sesión permite entrar para ver los resultados', async () => {
    await setup(makeCpba({ estado: 'CERRADO' }));
    const spy = jest.fn();
    component.iniciarSesion.subscribe(spy);

    expect(fixture.nativeElement.textContent).toContain(
      'inicia sesión para ver tus resultados',
    );
    fixture.nativeElement
      .querySelector('[data-testid="cpba-iniciar-sesion-btn"]')
      .click();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('CERRADO con sesión no vuelve a pedir que entre', async () => {
    await setup(makeCpba({ estado: 'CERRADO' }), { autenticado: true });

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="cpba-iniciar-sesion-btn"]',
      ),
    ).toBeNull();
  });
});
