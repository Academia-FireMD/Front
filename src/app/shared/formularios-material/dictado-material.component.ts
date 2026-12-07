import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnDestroy,
  signal,
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CapacidadesEstudioR12 } from '../../estudio/estudio-capacidades';

export interface CampoDictadoMaterial {
  etiqueta: string;
  control: FormControl<string | null>;
}

/** La voz pertenece a la sesión del campus. Solo modifica el control elegido,
 * nunca guarda ni publica un ejercicio. Sirve también en editor R12 y PDF. */
@Component({
  selector: 'app-dictado-material',
  standalone: true,
  imports: [ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dictado-material">
      <label>
        <span>Campo para dictar</span>
        <select
          aria-label="Campo para dictar"
          [value]="campo()"
          (change)="elegir(+$any($event.target).value)"
          [disabled]="activo()"
        >
          @for (c of campos; track $index) {
            <option [value]="$index" [disabled]="c.control.disabled">
              {{ c.etiqueta }}
            </option>
          }
        </select>
      </label>
      <button
        pButton
        type="button"
        [label]="activo() ? 'Parar dictado' : 'Dictar'"
        [icon]="activo() ? 'pi pi-stop' : 'pi pi-microphone'"
        [disabled]="!campos.length || (!activo() && campoInvalido())"
        (click)="alternar()"
      ></button>
    </div>
    <p role="status" class="dictado-estado">{{ estado() }} {{ parcial() }}</p>
  `,
  styles: [
    `
      :host {
        display: block;
        margin-bottom: 1rem;
        min-width: 0;
      }
      .dictado-material {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        gap: 0.75rem;
        padding: 0.75rem;
        border: 1px solid var(--surface-border);
        border-radius: 8px;
        background: var(--surface-ground);
      }
      label {
        display: grid;
        flex: 1;
        gap: 0.3rem;
        min-width: 10rem;
      }
      select {
        min-height: 44px;
        max-width: 100%;
        color: var(--text-color);
        background: var(--surface-card);
        border: 1px solid var(--surface-border);
        border-radius: 6px;
        padding: 0.45rem;
        font: inherit;
      }
      button {
        min-height: 44px;
      }
      .dictado-estado {
        margin: 0.25rem 0;
        color: var(--text-color-secondary);
        font-size: 0.85rem;
      }
    `,
  ],
})
export class DictadoMaterialComponent implements OnDestroy {
  @Input({ required: true }) campos: CampoDictadoMaterial[] = [];
  readonly campo = signal(0);
  readonly activo = signal(false);
  readonly estado = signal('Puedes dictar o escribir cada campo.');
  readonly parcial = signal('');
  private secuencia = 0;
  private vigente = true;
  private controlActivo?: FormControl<string | null>;
  private readonly capacidades = new CapacidadesEstudioR12(
    () => this.vigente,
    (aviso) => {
      if (!this.activo() || aviso.token !== this.secuencia) return;
      if (aviso.estado === 'listening') this.estado.set('Escuchando…');
      if (aviso.estado === 'idle') {
        this.activo.set(false);
        this.parcial.set('');
        this.estado.set(
          aviso.razon === 'stopped'
            ? 'Dictado detenido.'
            : 'Dictado no disponible; puedes continuar escribiendo.',
        );
      }
      if (aviso.parcial !== undefined) this.parcial.set(aviso.parcial);
      if (
        aviso.final &&
        this.controlActivo &&
        !this.controlActivo.disabled &&
        this.campos.some((c) => c.control === this.controlActivo)
      ) {
        const previo = this.controlActivo.value?.trimEnd() ?? '';
        const final = aviso.final.trim();
        if (final) {
          this.controlActivo.setValue((previo ? previo + ' ' : '') + final);
          this.controlActivo.markAsDirty();
        }
        this.parcial.set('');
      }
    },
  );
  elegir(indice: number) {
    if (
      !this.activo() &&
      this.campos[indice] &&
      !this.campos[indice].control.disabled
    )
      this.campo.set(indice);
  }
  campoInvalido() {
    return (
      !this.campos[this.campo()] || this.campos[this.campo()].control.disabled
    );
  }
  async alternar() {
    if (!this.vigente) return;
    if (this.activo()) {
      await this.capacidades.ejecutar({
        op: 'voz-parar',
        token: this.secuencia,
        finalizar: true,
      });
      return;
    }
    if (this.campoInvalido()) return;
    this.controlActivo = this.campos[this.campo()].control;
    const token = ++this.secuencia;
    this.activo.set(true);
    this.estado.set('Esperando permiso del navegador…');
    try {
      await this.capacidades.ejecutar({ op: 'voz-iniciar', token });
    } catch {
      if (this.vigente && token === this.secuencia) {
        this.activo.set(false);
        this.parcial.set('');
        this.estado.set('Dictado no disponible; puedes continuar escribiendo.');
      }
    }
  }
  ngOnDestroy() {
    this.vigente = false;
    this.capacidades.cerrar();
  }
}
