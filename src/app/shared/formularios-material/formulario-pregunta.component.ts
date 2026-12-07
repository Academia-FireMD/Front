import { Component, Input } from '@angular/core';
import { FormArray, FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputGroupModule } from 'primeng/inputgroup';
import { InputGroupAddonModule } from 'primeng/inputgroupaddon';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { getLetter } from '../../utils/utils';
import {
  CampoMaterialComponent,
  FormatoMaterial,
} from './campo-material.component';

@Component({
  selector: 'app-formulario-pregunta',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputGroupModule,
    InputGroupAddonModule,
    InputTextModule,
    InputTextareaModule,
    CampoMaterialComponent,
  ],
  templateUrl: './formulario-pregunta.component.html',
  styleUrl: './formulario-pregunta.component.scss',
})
export class FormularioPreguntaComponent {
  private static siguienteId = 0;
  readonly grupoCorrecta =
    'correcta-material-' + FormularioPreguntaComponent.siguienteId++;
  @Input({ required: true }) enunciado!: FormControl<string | null>;
  @Input({ required: true }) solucion!: FormControl<string | null>;
  @Input({ required: true }) respuestas!: FormArray<FormControl<string | null>>;
  @Input({ required: true }) correcta!: FormControl<number | null>;
  @Input() formato: FormatoMaterial = 'markdown';
  @Input() etiquetaSolucion = 'Solución (opcional)';
  @Input() minRespuestas = 0;
  @Input() maxRespuestas = Infinity;
  @Input() bloquearRespuestas = false;
  @Input() deshabilitado = false;

  letraOpcion(i: number): string {
    const letra = getLetter(i);
    return this.formato === 'texto' ? letra.toUpperCase() : letra;
  }

  seleccionar(i: number): void {
    if (
      this.deshabilitado ||
      this.correcta.disabled ||
      (!this.bloquearRespuestas && this.respuestas.at(i).disabled)
    )
      return;
    this.correcta.setValue(i);
    this.correcta.markAsDirty();
  }

  habilitarRespuestas(): void {
    if (!this.bloquearRespuestas || this.deshabilitado) return;
    this.respuestas.controls.forEach((control) => control.enable());
  }

  bloquearEdicion(): void {
    if (!this.bloquearRespuestas || this.deshabilitado) return;
    this.respuestas.controls.forEach((control) => control.disable());
    this.respuestas.markAsPristine();
  }

  agregar(): void {
    if (
      this.deshabilitado ||
      this.respuestas.length >= this.maxRespuestas ||
      (!this.bloquearRespuestas &&
        this.respuestas.length &&
        this.respuestas.disabled)
    )
      return;
    this.respuestas.push(new FormControl<string | null>(''));
    this.respuestas.markAsDirty();
  }

  retirar(i: number): void {
    if (
      this.deshabilitado ||
      this.correcta.disabled ||
      this.respuestas.length <= this.minRespuestas ||
      (!this.bloquearRespuestas && this.respuestas.at(i).disabled)
    )
      return;
    const anterior = this.correcta.value;
    this.respuestas.removeAt(i);
    if (anterior === i) this.correcta.setValue(null);
    else if (anterior !== null && anterior > i)
      this.correcta.setValue(anterior - 1);
    if (anterior !== this.correcta.value) this.correcta.markAsDirty();
    this.respuestas.markAsDirty();
  }
}
