import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ImpugnacionesExamen } from '../../../models/examen.model';
import { ImpugnacionesExamenComponent } from './impugnaciones-examen.component';

const pregunta = (
  preguntaId: number,
  estado: 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA',
  anulada: boolean,
) => ({
  preguntaId,
  identificador: `P-${preguntaId}`,
  descripcion: `Enunciado ${preguntaId}`,
  respuestas: ['Uno', 'Dos'],
  respuestaCorrectaIndex: 1,
  deReserva: false,
  anulada,
  estado,
  solicitudes: [
    {
      id: preguntaId * 10,
      motivo: '<img src=x onerror=alert(1)> está mal',
      createdAt: '2026-12-28T10:00:00.000Z',
      estado,
      alumno: 'Ana Pérez',
    },
  ],
});

const datos: ImpugnacionesExamen = {
  pendientes: 1,
  alumnos: 3,
  preguntas: [
    pregunta(1, 'ACEPTADA', true),
    pregunta(2, 'RECHAZADA', false),
    pregunta(3, 'PENDIENTE', false),
  ],
};

describe('ImpugnacionesExamenComponent', () => {
  let fixture: ComponentFixture<ImpugnacionesExamenComponent>;
  let component: ImpugnacionesExamenComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const tarjetas = () =>
    Array.from(
      el().querySelectorAll<HTMLElement>('[data-testid="impugnacion"]'),
    );
  const botones = (tarjeta: HTMLElement) =>
    Array.from(tarjeta.querySelectorAll('button')).map((b) =>
      b.textContent!.trim(),
    );
  const pulsar = (tarjeta: HTMLElement, texto: string) =>
    Array.from(tarjeta.querySelectorAll('button'))
      .find((b) => b.textContent!.trim() === texto)!
      .click();

  beforeEach(() => {
    fixture = TestBed.createComponent(ImpugnacionesExamenComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('impugnaciones', datos);
    fixture.detectChanges();
  });

  it('pone las pendientes primero, con su estado y sus acciones', () => {
    const [primera, segunda, tercera] = tarjetas();
    expect(primera.textContent).toContain('P-3');
    expect(primera.textContent).toContain('Por revisar');
    expect(botones(primera)).toEqual(['Anular para todos', 'Mantener']);
    expect(segunda.textContent).toContain('Anulada para todos');
    expect(botones(segunda)).toEqual(['Volver a contar']);
    expect(tercera.textContent).toContain('Se mantiene');
    expect(botones(tercera)).toEqual(['Anular para todos']);
    expect(el().textContent).toContain('1 pregunta por revisar');
  });

  it('muestra enunciado, respuesta correcta y motivos como texto', () => {
    const [primera] = tarjetas();
    expect(primera.textContent).toContain('Enunciado 3');
    expect(
      primera.querySelector('[data-testid="respuesta-correcta"]')!.textContent,
    ).toContain('Dos');
    expect(primera.textContent).toContain('Ana Pérez');
    expect(primera.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(primera.querySelector('img')).toBeNull();
  });

  it('emite cada acción con su pregunta', () => {
    const anular = jest.fn();
    const mantener = jest.fn();
    const contar = jest.fn();
    component.anular.subscribe(anular);
    component.mantener.subscribe(mantener);
    component.volverAContar.subscribe(contar);
    const [primera, segunda] = tarjetas();

    pulsar(primera, 'Anular para todos');
    pulsar(primera, 'Mantener');
    pulsar(segunda, 'Volver a contar');

    expect(anular).toHaveBeenCalledWith(3);
    expect(mantener).toHaveBeenCalledWith(3);
    expect(contar).toHaveBeenCalledWith(1);
  });

  it('bloquea las acciones mientras hay una en curso', () => {
    fixture.componentRef.setInput('preguntaEnProceso', 3);
    fixture.detectChanges();

    expect(
      Array.from(el().querySelectorAll('button')).every((b) => b.disabled),
    ).toBe(true);
  });

  it('ofrece reintentar si falla la carga', () => {
    const reintentar = jest.fn();
    component.reintentar.subscribe(reintentar);
    fixture.componentRef.setInput('impugnaciones', null);
    fixture.componentRef.setInput('errorCarga', true);
    fixture.detectChanges();

    pulsar(el(), 'Reintentar');
    expect(reintentar).toHaveBeenCalled();
  });
});
