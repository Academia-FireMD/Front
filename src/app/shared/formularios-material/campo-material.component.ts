import { Component, Input, ViewEncapsulation } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MarkdownEditorComponent } from '../markdown-editor/markdown-editor.component';

export type FormatoMaterial = 'markdown' | 'texto';

/** En modo texto las cadenas se editan literalmente, sin interpretación Markdown. */
@Component({
  selector: 'app-campo-material',
  standalone: true,
  imports: [ReactiveFormsModule, InputTextareaModule, MarkdownEditorComponent],
  template: `
    @if (formato === 'markdown') {
      <div class="markdown-container">
        <div class="editor">
          <h3>{{ etiqueta }}</h3>
          <app-markdown-editor
            [id]="editorId"
            [attr.aria-label]="etiqueta"
            [attr.inert]="deshabilitado || control.disabled ? '' : null"
            [formControl]="control"
          />
        </div>
      </div>
    } @else {
      <label class="block mb-2" [for]="textoId">{{ etiqueta }}</label>
      <textarea
        pInputTextarea
        class="w-full"
        rows="4"
        [id]="textoId"
        [formControl]="control"
        [readOnly]="deshabilitado"
      ></textarea>
    }
  `,
  styleUrl: './campo-material.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class CampoMaterialComponent {
  private static siguienteId = 0;
  readonly textoId = 'campo-material-' + CampoMaterialComponent.siguienteId++;
  @Input({ required: true }) control!: FormControl<string | null>;
  @Input({ required: true }) etiqueta!: string;
  @Input({ required: true }) editorId!: string;
  @Input() formato: FormatoMaterial = 'markdown';
  @Input() deshabilitado = false;
}
