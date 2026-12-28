import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom, timeout, timer } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { isEqual } from 'lodash';
import { ButtonModule } from 'primeng/button';
import {
  AprobacionEditorial,
  LibrilloMaterialEditorService,
  ItemMaterialDoc,
  MarcaMaterialDoc,
  AnclaMaterial,
  CAMPOS_MATERIAL,
  TipoMaterialDoc,
} from './librillo-material-editor.service';

type Elemento = ItemMaterialDoc | MarcaMaterialDoc;
type Fila = { etiqueta: string; valor: string };
const registro = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x);
const texto = (x: unknown): x is string => typeof x === 'string';
const listaTexto = (x: unknown): x is string[] =>
  Array.isArray(x) && x.every(texto);
const entero = (x: unknown) => Number.isSafeInteger(x) && Number(x) >= 1;

function anclaValida(x: unknown): boolean {
  if (!registro(x)) return false;
  if (x['formato'] === 'r12')
    return (
      entero(x['hoja']) &&
      Array.isArray(x['ev']) &&
      x['ev'].length > 0 &&
      x['ev'].every(
        (e) =>
          texto(e) ||
          (Array.isArray(e) &&
            texto(e[0]) &&
            (e[1] === undefined || Number.isInteger(e[1])) &&
            (e[2] === undefined || typeof e[2] === 'boolean')),
      )
    );
  return (
    x['formato'] === 'pdf' &&
    entero(x['pagina']) &&
    texto(x['revision']) &&
    Array.isArray(x['rectangulos']) &&
    x['rectangulos'].length > 0 &&
    x['rectangulos'].every(
      (r) =>
        registro(r) &&
        ['x', 'y', 'ancho', 'alto'].every(
          (k) => typeof r[k] === 'number' && Number.isFinite(r[k]),
        ),
    ) &&
    (x['texto'] === undefined || texto(x['texto']))
  );
}
function extrasMaterial(e: unknown): Record<string, unknown> {
  if (
    !registro(e) ||
    !registro(e['contenido']) ||
    !['test', 'cards', 'datos'].includes(String(e['tipo']))
  )
    return {};
  const permitidos = CAMPOS_MATERIAL[e['tipo'] as TipoMaterialDoc];
  return Object.fromEntries(
    Object.entries(e['contenido']).filter(([k]) => !permitidos.includes(k)),
  );
}
function extrasValidos(antes: unknown, despues: unknown) {
  const a = extrasMaterial(antes),
    b = extrasMaterial(despues);
  if (!Object.keys(a).length && !Object.keys(b).length) return true;
  return (
    registro(antes) &&
    registro(despues) &&
    antes['origen'] === 'r12' &&
    despues['origen'] === 'r12' &&
    antes['tipo'] === despues['tipo'] &&
    isEqual(a, b)
  );
}
function elementoValido(x: unknown, id: string, marca: boolean): boolean {
  if (
    !registro(x) ||
    x['id'] !== id ||
    !['r12', 'documental'].includes(String(x['origen']))
  )
    return false;
  if (marca)
    return (
      ['SUGERIDO', 'HUECO', 'TRAMPA'].includes(String(x['tipo'])) &&
      (x['ancla'] === undefined || anclaValida(x['ancla'])) &&
      (x['d'] === undefined || [1, 2, 3].includes(Number(x['d']))) &&
      (x['color'] === undefined || texto(x['color']))
    );
  if (
    !Array.isArray(x['anclas']) ||
    !x['anclas'].every(anclaValida) ||
    !texto(x['claveEvaluacion']) ||
    !registro(x['contenido'])
  )
    return false;
  const c = x['contenido'];
  const opcional = (keys: string[]) =>
    keys.every((k) => c[k] === undefined || texto(c[k]));
  const camposPermitidos = (keys: string[]) =>
    x['origen'] === 'r12' || Object.keys(c).every((k) => keys.includes(k));
  if (x['tipo'] === 'test')
    return (
      camposPermitidos(['q', 'o', 'ok', 'd', 'x', 'tr', 'exp', 'trampa']) &&
      texto(c['q']) &&
      listaTexto(c['o']) &&
      c['o'].length >= 2 &&
      Number.isInteger(c['ok']) &&
      Number(c['ok']) >= 0 &&
      Number(c['ok']) < c['o'].length &&
      [1, 2, 3].includes(Number(c['d'])) &&
      opcional(['x', 'exp', 'trampa']) &&
      (c['tr'] === undefined || texto(c['tr']) || typeof c['tr'] === 'boolean')
    );
  if (x['tipo'] === 'cards')
    return (
      camposPermitidos(['f', 'b', 'd']) &&
      texto(c['f']) &&
      texto(c['b']) &&
      [1, 2, 3].includes(Number(c['d']))
    );
  if (x['tipo'] === 'datos')
    return (
      camposPermitidos(['q', 'v', 'g', 'alt']) &&
      texto(c['q']) &&
      texto(c['v']) &&
      ['c', 'l'].includes(String(c['g'])) &&
      (c['alt'] === undefined || listaTexto(c['alt']))
    );
  return false;
}
export function resumenValido(x: unknown): x is AprobacionEditorial['resumen'] {
  if (!registro(x) || !Array.isArray(x['items']) || !Array.isArray(x['marcas']))
    return false;
  return [x['items'], x['marcas']].every((cambios, tipo) => {
    const ids = new Set<string>();
    return cambios.every((c) => {
      if (
        !registro(c) ||
        !texto(c['id']) ||
        ids.has(c['id']) ||
        (c['antes'] === null && c['despues'] === null)
      )
        return false;
      ids.add(c['id']);
      return (
        (tipo === 1 || extrasValidos(c['antes'], c['despues'])) &&
        [c['antes'], c['despues']].every(
          (e) => e === null || elementoValido(e, c['id'] as string, tipo === 1),
        )
      );
    });
  });
}
const etiquetas: Record<string, string> = {
  test: 'Pregunta',
  cards: 'Flashcard',
  datos: 'Dato clave',
  SUGERIDO: 'Subrayado sugerido',
  HUECO: 'Hueco',
  TRAMPA: 'Trampa',
};

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, ButtonModule],
  template: ` <main class="revision">
    <a
      pButton
      class="p-button-text"
      [routerLink]="['/app/documentacion/librillo/editor', id]"
      >← Volver al editor</a
    >
    <h1>Revisar publicación del Librillo</h1>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    @if (datos(); as d) {
      <h2>{{ d.titulo }}</h2>
      <p>
        Revisión exacta: <code>{{ d.revision }}</code>
      </p>
      <p>Caduca: {{ d.expiresAt | date: 'medium' }} · {{ d.estado }}</p>
      <h3>Resumen de los cambios solicitados</h3>
      <div class="contadores">
        <span
          ><strong>{{ d.resumen.items.length }}</strong> Material</span
        >
        <span
          ><strong>{{ d.resumen.marcas.length }}</strong> Marcas</span
        >
        <span
          ><strong>{{ contar(d, 'alta') }}</strong> Altas</span
        >
        <span
          ><strong>{{ contar(d, 'edicion') }}</strong> Modificaciones</span
        >
        <span
          ><strong>{{ contar(d, 'baja') }}</strong> Retiradas</span
        >
      </div>
      @for (c of cambios(d); track c.id) {
        <section class="cambio">
          <header class="cambio-cabecera">
            <span class="operacion">{{
              c.antes ? (c.despues ? 'Modificar' : 'Retirar') : 'Añadir'
            }}</span>
            <h4>{{ etiqueta(c.despues ?? c.antes) }}</h4>
          </header>
          <div class="comparacion">
            <div>
              <h5>Antes</h5>
              @if (c.antes; as elemento) {
                <ng-container
                  [ngTemplateOutlet]="detalle"
                  [ngTemplateOutletContext]="{ $implicit: elemento }"
                />
              } @else {
                <p class="ausente">No existía</p>
              }
            </div>
            <div>
              <h5>Después</h5>
              @if (c.despues; as elemento) {
                <ng-container
                  [ngTemplateOutlet]="detalle"
                  [ngTemplateOutletContext]="{ $implicit: elemento }"
                />
              } @else {
                <p class="ausente">Se retira del documento</p>
              }
            </div>
          </div>
        </section>
      }
      <ng-template #detalle let-elemento>
        <dl>
          @for (f of campos(elemento); track $index) {
            <dt>{{ f.etiqueta }}</dt>
            <dd>{{ f.valor }}</dd>
          }
        </dl>
      </ng-template>
      @if (disponible()) {
        <label
          ><input
            type="checkbox"
            [checked]="confirmada()"
            (change)="confirmada.set($any($event.target).checked)"
            [disabled]="ocupado()"
          />
          He revisado el resumen y autorizo esta revisión exacta.</label
        >
        <button
          pButton
          type="button"
          label="Aprobar revisión"
          [disabled]="!confirmada() || ocupado()"
          (click)="aprobar()"
        ></button>
        <p>
          Esta acción solo autoriza la publicación; no publica el documento.
        </p>
      } @else if (d.estado === 'APROBADA') {
        <p role="status">
          Revisión aprobada. La publicación todavía debe ejecutarse mediante la
          solicitud correspondiente.
        </p>
      } @else {
        <p role="status">Esta solicitud ya no admite aprobación.</p>
      }
    } @else if (ocupado()) {
      <p role="status">Cargando solicitud…</p>
    }
  </main>`,
  styles: [
    `
      .revision {
        max-width: 64rem;
        margin: 1rem auto;
        padding: 1rem;
        background: var(--surface-card);
        color: var(--text-color);
        border-radius: 8px;
      }
      .contadores {
        display: flex;
        flex-wrap: wrap;
        gap: 0.6rem;
        margin: 0.75rem 0;
      }
      .contadores span {
        padding: 0.5rem 0.8rem;
        background: var(--surface-ground);
        border: 1px solid var(--surface-border);
        border-radius: 6px;
      }
      .contadores strong {
        font-size: 1.1rem;
        margin-right: 0.25rem;
      }
      .cambio-cabecera {
        display: flex;
        gap: 0.6rem;
        align-items: center;
      }
      .operacion {
        font-size: 0.8rem;
        font-weight: 700;
        background: var(--surface-ground);
        border: 1px solid var(--surface-border);
        padding: 0.3rem 0.5rem;
        border-radius: 5px;
      }
      dl {
        margin: 0.4rem 0;
        padding: 0.65rem;
        background: var(--surface-ground);
        border: 1px solid var(--surface-border);
        border-radius: 6px;
      }
      dt {
        font-size: 0.82rem;
        font-weight: 650;
        color: var(--text-color-secondary);
      }
      dd {
        margin: 0.15rem 0 0.65rem;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        line-height: 1.5;
      }
      dd:last-child {
        margin-bottom: 0;
      }
      .ausente {
        color: var(--text-color-secondary);
      }
      .revision label {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        margin: 1rem 0;
      }
      .revision code {
        overflow-wrap: anywhere;
      }
      .cambio {
        border: 1px solid var(--surface-border);
        border-radius: 8px;
        margin: 1rem 0;
        padding: 0.85rem;
      }
      .cambio h4,
      .cambio h5 {
        margin: 0.35rem 0;
      }
      .comparacion {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
        gap: 1rem;
      }
      .comparacion div {
        min-width: 0;
      }
    `,
  ],
})
export class LibrilloAprobacionComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(LibrilloMaterialEditorService);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly sesion = this.auth.sessionSnapshot();
  private readonly ahora = signal(Date.now());
  readonly id = Number(this.route.snapshot.paramMap.get('documentoId'));
  private readonly aprobacionId =
    this.route.snapshot.paramMap.get('aprobacionId') ?? '';
  readonly datos = signal<AprobacionEditorial | null>(null);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly confirmada = signal(false);

  constructor() {
    timer(0, 1000)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.ahora.set(Date.now()));
    this.auth.currentIdentity$
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        if (!this.auth.isSessionCurrent(this.sesion)) {
          this.datos.set(null);
          this.error.set('La sesión ha cambiado. Vuelve a abrir la solicitud.');
        }
      });
    void this.cargar();
  }
  disponible() {
    const d = this.datos();
    return (
      d?.estado === 'PENDIENTE' &&
      Date.parse(d.expiresAt) > this.ahora() &&
      this.auth.isSessionCurrent(this.sesion)
    );
  }
  private async cargar() {
    this.ocupado.set(true);
    try {
      const d = await firstValueFrom(
        this.api
          .aprobacion(this.id, this.aprobacionId)
          .pipe(timeout(15000), takeUntilDestroyed(this.destroy)),
      );
      if (!this.auth.isSessionCurrent(this.sesion)) return;
      if (
        d.documentoId !== this.id ||
        !d.revision ||
        !Number.isFinite(Date.parse(d.expiresAt)) ||
        !resumenValido(d.resumen)
      ) {
        this.error.set(
          'El resumen de revisión no es válido y no puede autorizarse. Solicita una nueva revisión.',
        );
        return;
      }
      this.datos.set(d);
    } catch (e) {
      this.notificar(e);
    } finally {
      this.ocupado.set(false);
    }
  }
  async aprobar() {
    const d = this.datos();
    if (!d || !this.disponible() || !this.confirmada() || this.ocupado())
      return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const resultado = await firstValueFrom(
        this.api
          .aprobar(this.id, this.aprobacionId, d.revision)
          .pipe(timeout(15000), takeUntilDestroyed(this.destroy)),
      );
      if (!this.auth.isSessionCurrent(this.sesion)) return;
      if (resultado.estado !== 'APROBADA' || resultado.revision !== d.revision)
        throw new Error('Respuesta inválida');
      this.datos.set({ ...d, estado: resultado.estado });
    } catch (e) {
      this.notificar(e);
      this.confirmada.set(false);
    } finally {
      this.ocupado.set(false);
    }
  }
  cambios(
    d: AprobacionEditorial,
  ): { id: string; antes: Elemento | null; despues: Elemento | null }[] {
    return [...d.resumen.items, ...d.resumen.marcas];
  }
  contar(d: AprobacionEditorial, tipo: 'alta' | 'edicion' | 'baja') {
    return this.cambios(d).filter((c) =>
      tipo === 'alta'
        ? !c.antes
        : tipo === 'baja'
          ? !c.despues
          : c.antes && c.despues,
    ).length;
  }
  etiqueta(e: Elemento | null) {
    return e ? etiquetas[e.tipo] : 'Material';
  }
  campos(e: Elemento): Fila[] {
    const filas: Fila[] = [];
    const add = (etiqueta: string, valor: unknown) => {
      if (valor !== undefined && valor !== null && valor !== '')
        filas.push({ etiqueta, valor: String(valor) });
    };
    add(
      'Origen',
      e.origen === 'r12' ? 'Material importado' : 'Material del documento',
    );
    if ('contenido' in e) {
      const c = e.contenido;
      if (Object.keys(extrasMaterial(e)).length)
        add('Metadatos de origen', 'Se conservan sin cambios.');
      if (e.tipo === 'test') {
        add('Enunciado', c.q);
        c.o?.forEach((op, i) =>
          add(
            'Opción ' +
              String.fromCharCode(65 + i) +
              (i === c.ok ? ' · Correcta' : ''),
            op,
          ),
        );
        add('Explicación', c.exp ?? c.x);
        if (c.exp !== undefined && c.x !== undefined && c.x !== c.exp)
          add('Explicación de origen', c.x);
        add(
          'Trampa',
          c.trampa ?? (typeof c.tr === 'boolean' ? (c.tr ? 'Sí' : 'No') : c.tr),
        );
        if (c.trampa !== undefined && c.tr !== undefined && c.tr !== c.trampa)
          add('Trampa de origen', c.tr);
      } else if (e.tipo === 'cards') {
        add('Anverso', c.f);
        add('Reverso', c.b);
      } else {
        add('Enunciado', c.q);
        add('Valor correcto', c.v);
        add('Grupo', c.g === 'c' ? 'Cifras y plazos' : 'Normas y fechas');
        add('Alternativas', c.alt?.join(' · '));
      }
      add(
        'Dificultad',
        c.d ? ['', 'Fácil', 'Media', 'Difícil'][c.d] : undefined,
      );
      if (!e.anclas.length) add('Referencia', 'Todo el documento');
      e.anclas.forEach((a) => add('Referencia', this.referencia(a)));
    } else {
      add('Tipo de marca', etiquetas[e.tipo]);
      add('Color', e.color);
      add(
        'Dificultad',
        e.d ? ['', 'Fácil', 'Media', 'Difícil'][e.d] : undefined,
      );
      add(
        'Referencia',
        e.ancla ? this.referencia(e.ancla) : 'Pendiente de anclar',
      );
    }
    return filas;
  }
  private referencia(a: AnclaMaterial) {
    return a.formato === 'pdf'
      ? 'Página ' +
          a.pagina +
          ' · ' +
          (a.texto || a.rectangulos.length + ' zona(s)')
      : 'Hoja ' +
          a.hoja +
          ' · ' +
          a.ev.map((e) => (Array.isArray(e) ? e[0] : e)).join(' · ');
  }
  private notificar(e: unknown) {
    const status = e instanceof HttpErrorResponse ? e.status : 0;
    this.error.set(
      status === 403 || status === 404
        ? 'Solicitud no disponible para tu cuenta.'
        : status === 409 || status === 410
          ? 'Solicitud caducada o revisión obsoleta. Solicita otra aprobación.'
          : 'No se pudo consultar o aprobar la solicitud.',
    );
    if ([403, 404, 409, 410].includes(status)) this.datos.set(null);
  }
}
