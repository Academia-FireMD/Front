import { Component, Input } from '@angular/core';
import { FormControl } from '@angular/forms';
import {
  CampoMaterialComponent,
  FormatoMaterial,
} from './campo-material.component';

@Component({
  selector: 'app-formulario-flashcard',
  standalone: true,
  imports: [CampoMaterialComponent],
  template: `
    <div class="grid">
      <app-campo-material
        class="col-12 py-3"
        [control]="anverso"
        [formato]="formato"
        [etiqueta]="etiquetaAnverso"
        [deshabilitado]="deshabilitado"
        editorId="editor-enunciado"
      />
    </div>
    <app-campo-material
      class="col-12 px-0 pt-3"
      [control]="reverso"
      [formato]="formato"
      [etiqueta]="etiquetaReverso"
      [deshabilitado]="deshabilitado"
      editorId="editor"
    />
  `,
  styles: [':host { display: block; min-width: 0; }'],
})
export class FormularioFlashcardComponent {
  @Input({ required: true }) anverso!: FormControl<string | null>;
  @Input({ required: true }) reverso!: FormControl<string | null>;
  @Input() formato: FormatoMaterial = 'markdown';
  @Input() etiquetaAnverso = 'Enunciado';
  @Input() etiquetaReverso = 'Solución';
  @Input() deshabilitado = false;
}
