import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormControl } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FormularioPreguntaComponent } from './formulario-pregunta.component';
import { FormularioFlashcardComponent } from './formulario-flashcard.component';

describe('Formularios comunes de material', () => {
  const ctrl = (v: string | null = '') => new FormControl<string | null>(v);
  let fixture: ComponentFixture<FormularioPreguntaComponent>;
  let respuestas: FormArray<FormControl<string | null>>;
  let correcta: FormControl<number | null>;
  const buscar = (label: string) =>
    fixture.nativeElement.querySelector('[aria-label="' + label + '"]');
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        FormularioPreguntaComponent,
        FormularioFlashcardComponent,
        NoopAnimationsModule,
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FormularioPreguntaComponent);
    respuestas = new FormArray([ctrl('uno'), ctrl('dos'), ctrl('tres')]);
    correcta = new FormControl<number | null>(1);
    fixture.componentRef.setInput('enunciado', ctrl('¿**Literal**?'));
    fixture.componentRef.setInput('solucion', ctrl('explicación'));
    fixture.componentRef.setInput('respuestas', respuestas);
    fixture.componentRef.setInput('correcta', correcta);
    fixture.componentRef.setInput('formato', 'texto');
    fixture.componentRef.setInput('minRespuestas', 2);
    fixture.componentRef.setInput('maxRespuestas', 4);
    fixture.detectChanges();
  });

  it('reindexa al borrar una anterior, y exige seleccionar si se quita la correcta', () => {
    buscar('Eliminar opción A').click();
    fixture.detectChanges();
    expect(correcta.value).toBe(0);
    expect(buscar('Opción A correcta').checked).toBe(true);
    expect(buscar('Eliminar opción A').disabled).toBe(true);
    fixture.componentInstance.agregar();
    fixture.detectChanges();
    buscar('Eliminar opción A').click();
    fixture.detectChanges();
    expect(correcta.value).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.respuesta-correcta'),
    ).toBeNull();
    buscar('Opción B correcta').click();
    fixture.detectChanges();
    expect(correcta.value).toBe(1);
    expect(buscar('Opción B correcta').checked).toBe(true);
    expect(respuestas.getRawValue()).toEqual(['tres', '']);
  });

  it('editar una opción no selecciona su fila; permite añadir hasta el máximo', () => {
    const input = buscar('Opción A');
    input.click();
    input.value = 'literal **a**\nsegunda línea';
    input.dispatchEvent(new Event('input'));
    expect(input.tagName).toBe('TEXTAREA');
    expect(input.rows).toBe(3);
    expect(respuestas.at(0).value).toBe('literal **a**\nsegunda línea');
    expect(correcta.value).toBe(1);
    fixture.componentInstance.agregar();
    fixture.componentInstance.agregar();
    fixture.detectChanges();
    expect(respuestas.length).toBe(4);
    expect(
      fixture.nativeElement.querySelector('.respuestas-actions button')
        .disabled,
    ).toBe(true);
  });

  it('el bloqueo del banco permite editar por doble click y guardar localmente sin perder datos', () => {
    fixture.componentRef.setInput('bloquearRespuestas', true);
    respuestas.disable();
    fixture.detectChanges();
    expect(buscar('Opción A')).toBeNull();
    fixture.nativeElement
      .querySelector('.respuesta-lectura')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();
    const input = buscar('Opción A');
    input.value = 'editada';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const guardar = Array.from(
      fixture.nativeElement.querySelectorAll(
        'button',
      ) as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Guardar cambios'))!;
    guardar.click();
    fixture.detectChanges();
    expect(buscar('Opción A')).toBeNull();
    expect(respuestas.getRawValue()[0]).toBe('editada');
    expect(respuestas.pristine).toBe(true);
  });

  it('respeta deshabilitado y mantiene el texto original sin toolbar', () => {
    fixture.componentRef.setInput('deshabilitado', true);
    fixture.detectChanges();
    expect(buscar('Opción A correcta').disabled).toBe(true);
    expect(buscar('Eliminar opción A').disabled).toBe(true);
    expect(buscar('Opción A').readOnly).toBe(true);
    const textarea = fixture.nativeElement.querySelector('textarea');
    expect(textarea.value).toBe('¿**Literal**?');
    expect(textarea.readOnly).toBe(true);
    expect(
      fixture.nativeElement.querySelector('app-markdown-editor'),
    ).toBeNull();
  });

  it('no añade opciones a un array explícitamente deshabilitado en modo no bloqueable', () => {
    const vacio = new FormArray<FormControl<string | null>>([]);
    vacio.disable();
    fixture.componentRef.setInput('respuestas', vacio);
    fixture.detectChanges();
    fixture.componentInstance.agregar();
    expect(vacio.length).toBe(0);
    expect(
      fixture.nativeElement.querySelector('.respuestas-actions button')
        .disabled,
    ).toBe(true);
  });

  it('flashcard en texto conserva cadenas literales y etiquetas personalizadas', () => {
    const flash = TestBed.createComponent(FormularioFlashcardComponent);
    const anverso = ctrl('# Texto');
    const reverso = ctrl('**Reverso**');
    flash.componentRef.setInput('formato', 'texto');
    flash.componentRef.setInput('etiquetaAnverso', 'Anverso');
    flash.componentRef.setInput('etiquetaReverso', 'Reverso');
    flash.componentRef.setInput('anverso', anverso);
    flash.componentRef.setInput('reverso', reverso);
    flash.detectChanges();
    const labels = Array.from(
      flash.nativeElement.querySelectorAll(
        'label',
      ) as NodeListOf<HTMLLabelElement>,
    );
    expect(labels.map((l) => l.textContent?.trim())).toEqual([
      'Anverso',
      'Reverso',
    ]);
    const textarea = labels[1].control as HTMLTextAreaElement;
    expect(textarea.value).toBe('**Reverso**');
    textarea.value = '<literal>\nSegunda línea';
    textarea.dispatchEvent(new Event('input'));
    expect(reverso.value).toBe('<literal>\nSegunda línea');
    expect(anverso.value).toBe('# Texto');
  });
});
