import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, timeout } from 'rxjs';
import { aparienciaEstudio } from '../estudio/estudio-tema';
import { prepararDocumentoEstudio } from '../estudio/estudio-documento';
import { AuthService } from '../services/auth.service';
import { parametrosListaDocumentacion } from './documentation-list-state';
import {
  DocumentoR12,
  EjercicioR12,
  HojaR12,
  LibrilloR12EditorService,
  ReferenciaR12,
} from './librillo-r12-editor.service';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './librillo-r12-editor.component.html',
  styleUrl: './librillo-r12-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibrilloR12EditorComponent {
  private readonly api = inject(LibrilloR12EditorService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly sesion = this.auth.sessionSnapshot();
  readonly id = Number(this.route.snapshot.paramMap.get('documentoId'));
  readonly parametrosLista = parametrosListaDocumentacion(
    this.route.snapshot.queryParamMap,
  );
  readonly documento = signal<DocumentoR12 | null>(null);
  readonly hoja = signal(0);
  readonly revision = signal('');
  readonly publicado = signal(false);
  readonly ocupado = signal(false);
  readonly cambios = signal(false);
  readonly conflicto = signal(false);
  readonly aviso = signal('');
  readonly error = signal('');
  readonly previa = signal<SafeResourceUrl | null>(null);
  private url?: string;
  private instanciaPrevia?: string;
  private readonly framePrevia =
    viewChild<ElementRef<HTMLIFrameElement>>('framePrevia');

  @HostListener('window:campus-appearance-change')
  actualizarAparienciaPrevia() {
    if (!this.instanciaPrevia || !this.previa()) return;
    // El sandbox tiene origen opaco: solo se envía al Window del iframe activo.
    this.framePrevia()?.nativeElement.contentWindow?.postMessage(
      {
        instance: this.instanciaPrevia,
        type: 'appearance',
        apariencia: aparienciaEstudio(),
      },
      '*',
    );
  }

  constructor() {
    this.destroy.onDestroy(() => this.cerrarPrevia());
    this.auth.currentIdentity$
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        if (!this.auth.isSessionCurrent(this.sesion)) {
          this.conflicto.set(true);
          this.cerrarPrevia();
          this.error.set(
            'La sesión ha cambiado. Los cambios siguen en esta ventana; cópialos antes de salir.',
          );
        }
      });
    void this.cargar();
  }

  @HostListener('window:beforeunload', ['$event'])
  antesDeSalir(e: BeforeUnloadEvent) {
    if (this.cambios()) {
      e.preventDefault();
      e.returnValue = '';
    }
  }
  confirmarSalida() {
    return (
      !this.cambios() ||
      window.confirm('Hay cambios sin guardar. ¿Salir del editor?')
    );
  }
  async cargar() {
    if (!Number.isSafeInteger(this.id) || this.id <= 0) {
      this.error.set('Documento no disponible.');
      return;
    }
    this.ocupado.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(
        this.api.abrir(this.id).pipe(timeout(15000)),
      );
      if (this.auth.isSessionCurrent(this.sesion)) this.aplicar(r);
    } catch {
      this.error.set('No se pudo abrir la edición R12.');
    } finally {
      this.ocupado.set(false);
    }
  }
  private aplicar(r: {
    documento: DocumentoR12;
    revision: string;
    publicado: boolean;
  }) {
    if (!r.documento?.hojas?.length || !r.revision)
      throw new Error('Documento inválido');
    this.documento.set(structuredClone(r.documento));
    this.revision.set(r.revision);
    this.publicado.set(r.publicado);
    this.cambios.set(false);
    this.conflicto.set(false);
  }
  actual() {
    return this.documento()?.hojas[this.hoja()];
  }
  marcar() {
    this.cambios.set(true);
    this.aviso.set('');
  }
  referencia(ref: ReferenciaR12) {
    return typeof ref === 'string' ? ref : ref[0];
  }
  cambiarReferencia(refs: ReferenciaR12[], i: number, texto: string) {
    const ref = refs[i];
    refs[i] =
      typeof ref === 'string'
        ? texto
        : ([texto, ...ref.slice(1)] as ReferenciaR12);
    this.marcar();
  }
  bloqueReferencia(ref: ReferenciaR12) {
    return Array.isArray(ref) && typeof ref[1] === 'number' ? ref[1] : -1;
  }
  ultimaReferencia(ref: ReferenciaR12) {
    return Array.isArray(ref) && ref[2] === true;
  }
  ajustarReferencia(
    refs: ReferenciaR12[],
    i: number,
    bloque: number,
    ultima: boolean,
  ) {
    refs[i] = [this.referencia(refs[i]), bloque, ultima];
    this.marcar();
  }
  quitarReferencia(refs: ReferenciaR12[], i: number) {
    refs.splice(i, 1);
    this.marcar();
  }
  agregarReferencia(refs: ReferenciaR12[]) {
    refs.push('');
    this.marcar();
  }
  comprobar(): string[] {
    const problemas: string[] = [];
    for (const [i, h] of (this.documento()?.hojas ?? []).entries()) {
      const existe = (ref: ReferenciaR12) => {
        const [txt, bloque] = typeof ref === 'string' ? [ref, undefined] : ref;
        return (
          !!txt &&
          h.bloques.some(
            (b, n) =>
              (bloque == null || bloque < 0 || bloque === n) &&
              b[1].includes(txt),
          )
        );
      };
      for (const e of [...h.test, ...h.cards, ...(h.datos ?? [])])
        if (!e.ev.every(existe))
          problemas.push(
            `Hoja ${i + 1}: hay un fragmento que no aparece en su texto.`,
          );
      if (h.sub.some((s) => !existe(s.slice(1) as ReferenciaR12)))
        problemas.push(
          `Hoja ${i + 1}: hay un subrayado que no aparece en su texto.`,
        );
      if (
        h.test.some(
          (q) =>
            !q.o?.length ||
            !Number.isInteger(q.ok) ||
            q.ok! < 0 ||
            q.ok! >= q.o.length,
        )
      )
        problemas.push(`Hoja ${i + 1}: revisa la respuesta correcta.`);
    }
    return [...new Set(problemas)];
  }
  verificar() {
    const errores = this.comprobar();
    this.error.set(errores.join(' '));
    this.aviso.set(errores.length ? '' : 'Comprobación correcta.');
    return !errores.length;
  }
  async guardar(accion: 'borrador' | 'publicar') {
    const doc = this.documento();
    if (
      !doc ||
      this.ocupado() ||
      this.conflicto() ||
      !this.auth.isSessionCurrent(this.sesion) ||
      (accion === 'publicar' && !this.verificar())
    )
      return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const respuesta = await firstValueFrom(
        this.api
          .guardar(this.id, structuredClone(doc), this.revision(), accion)
          .pipe(timeout(15000)),
      );
      if (!this.auth.isSessionCurrent(this.sesion)) return;
      this.aplicar(respuesta);
      this.aviso.set(
        accion === 'publicar' ? 'Cambios publicados.' : 'Borrador guardado.',
      );
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 409) {
        this.conflicto.set(true);
        this.error.set(
          'Otra persona ha cambiado esta edición. Tus cambios siguen aquí; cópialos antes de recargar.',
        );
      } else
        this.error.set(
          'No se pudieron guardar los cambios. Revisa las referencias y vuelve a intentarlo.',
        );
    } finally {
      this.ocupado.set(false);
    }
  }
  async abrirPrevia() {
    if (this.cambios()) {
      this.error.set('Guarda el borrador antes de abrir la vista previa.');
      return;
    }
    if (
      this.ocupado() ||
      this.conflicto() ||
      !this.auth.isSessionCurrent(this.sesion)
    )
      return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const html = await firstValueFrom(
        this.api.previa(this.id).pipe(timeout(15000)),
      );
      if (!this.auth.isSessionCurrent(this.sesion)) return;
      const revision = new DOMParser()
        .parseFromString(html, 'text/html')
        .querySelector('meta[name="tf-librillo-contenido"]')
        ?.getAttribute('content');
      if (revision !== this.revision()) {
        this.conflicto.set(true);
        this.error.set(
          'La revisión del borrador ha cambiado. Tus cambios siguen aquí.',
        );
        return;
      }
      const instancia = crypto.randomUUID();
      const page = prepararDocumentoEstudio(
        html,
        { tipo: 'librillo', documentoId: this.id },
        {
          origin: location.origin,
          instance: instancia,
          edition: 'R12',
          drafts: {},
          apariencia: aparienciaEstudio(),
          preview: true,
        },
      );
      this.cerrarPrevia();
      this.instanciaPrevia = instancia;
      this.url = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
      this.previa.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.url));
    } catch {
      this.error.set('No se pudo abrir la vista previa.');
    } finally {
      this.ocupado.set(false);
    }
  }
  cerrarPrevia() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
    this.instanciaPrevia = undefined;
    this.previa.set(null);
  }
}
