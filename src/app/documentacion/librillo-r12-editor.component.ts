import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  FormsModule,
} from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, Subscription, timeout } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { aparienciaEstudio, logoR12Estudio } from '../estudio/estudio-tema';
import { prepararDocumentoEstudio } from '../estudio/estudio-documento';
import { AuthService } from '../services/auth.service';
import { AppearanceService } from '../services/appearance.service';
import { AppConfigService } from '../services/app-config.service';
import { isAppearancePreference } from '../shared/models/appearance.model';
import { FormularioPreguntaComponent } from '../shared/formularios-material/formulario-pregunta.component';
import { FormularioFlashcardComponent } from '../shared/formularios-material/formulario-flashcard.component';
import {
  CampoDictadoMaterial,
  DictadoMaterialComponent,
} from '../shared/formularios-material/dictado-material.component';
import { parametrosListaDocumentacion } from './documentation-list-state';
import {
  DocumentoR12,
  EditorialR12,
  EjercicioR12,
  LibrilloR12EditorService,
  ReferenciaR12,
} from './librillo-r12-editor.service';
import {
  adaptarSeleccionEditorial,
  IncidenciaEditorial,
  incidenciasEditoriales,
  ObjetivoEditorial,
  objetivoValido,
  PosicionEditorial,
  posicionValida,
  referenciaSeleccion,
  SeleccionEditorial,
  seleccionValida,
  TipoEditorial,
} from './librillo-r12-seleccion';

const preguntaControl = (e: EjercicioR12) =>
  new FormGroup({
    enunciado: new FormControl<string | null>(e.q ?? null),
    solucion: new FormControl<string | null>(e.exp ?? null),
    respuestas: new FormArray(
      (e.o ?? []).map((o) => new FormControl<string | null>(o)),
    ),
    correcta: new FormControl<number | null>(e.ok ?? null),
  });
const tarjetaControl = (e: EjercicioR12) =>
  new FormGroup({
    anverso: new FormControl<string | null>(e.f ?? null),
    reverso: new FormControl<string | null>(e.b ?? null),
  });

type Formulario = ObjetivoEditorial & {
  nuevo?: boolean;
  texto: string;
  ejercicio: EjercicioR12;
  refs: ReferenciaR12[];
  dificultad: number;
  pregunta?: ReturnType<typeof preguntaControl>;
  tarjeta?: ReturnType<typeof tarjetaControl>;
  posicion: PosicionEditorial;
};
const nombres: Record<TipoEditorial, string> = {
  bloques: 'Bloque',
  test: 'Pregunta',
  cards: 'Tarjeta',
  datos: 'Dato',
  sub: 'Subrayado',
};

@Component({
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    DialogModule,
    InputTextModule,
    InputTextareaModule,
    FormularioPreguntaComponent,
    FormularioFlashcardComponent,
    DictadoMaterialComponent,
  ],
  templateUrl: './librillo-r12-editor.component.html',
  styleUrl: './librillo-r12-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'editor-librillo-r12' },
})
export class LibrilloR12EditorComponent {
  private readonly api = inject(LibrilloR12EditorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroy = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private formularioCambios?: Subscription;
  private readonly auth = inject(AuthService);
  private readonly appearance = inject(AppearanceService);
  private readonly configCampus = inject(AppConfigService);
  private readonly sesion = this.auth.sessionSnapshot();
  readonly id = Number(this.route.snapshot.paramMap.get('documentoId'));
  readonly parametrosLista = parametrosListaDocumentacion(
    this.route.snapshot.queryParamMap,
  );
  readonly nombres = nombres;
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
  readonly modo = signal<'edicion' | 'alumno'>('edicion');
  readonly formulario = signal<Formulario | null>(null);
  camposDictado(f: Formulario): CampoDictadoMaterial[] {
    if (f.pregunta) {
      const c = f.pregunta.controls;
      return [
        { etiqueta: 'Enunciado', control: c.enunciado },
        ...c.respuestas.controls.map((control, i) => ({
          etiqueta: 'Opción ' + String.fromCharCode(65 + i),
          control,
        })),
        { etiqueta: 'Explicación', control: c.solucion },
      ];
    }
    return f.tarjeta
      ? [
          { etiqueta: 'Anverso', control: f.tarjeta.controls.anverso },
          { etiqueta: 'Reverso', control: f.tarjeta.controls.reverso },
        ]
      : [];
  }
  readonly dialogo = signal(false);
  readonly listaSub = signal(false);
  readonly problemas = signal<IncidenciaEditorial[]>([]);
  readonly seleccion = signal<SeleccionEditorial | null>(null);
  readonly tipoAgregar = signal<Exclude<TipoEditorial, 'bloques'>>('test');
  readonly eligiendoReferencia = signal<number | null>(null);
  readonly copia = signal('');
  private anterior?: DocumentoR12;
  private posicion: PosicionEditorial = { hoja: 0, desplazamiento: 0 };
  private url?: string;
  private instanciaPrevia?: string;
  private revisionPrevia?: string;
  private destruido = false;
  private readonly framePrevia =
    viewChild<ElementRef<HTMLIFrameElement>>('framePrevia');

  @HostListener('window:campus-appearance-change')
  actualizarAparienciaPrevia() {
    if (!this.instanciaPrevia || !this.previa()) return;
    this.framePrevia()?.nativeElement.contentWindow?.postMessage(
      {
        instance: this.instanciaPrevia,
        type: 'appearance',
        apariencia: aparienciaEstudio(this.appearance.preference()),
      },
      '*',
    );
  }

  constructor() {
    effect(() => {
      this.appearance.preference();
      this.actualizarAparienciaPrevia();
    });
    this.destroy.onDestroy(() => {
      this.destruido = true;
      this.cerrarPrevia();
      this.formularioCambios?.unsubscribe();
    });
    effect(() => {
      const f = this.formulario();
      const noEditable = this.ocupado() || this.conflicto();
      const control = f?.pregunta ?? f?.tarjeta;
      if (!control) return;
      if (noEditable) control.disable({ emitEvent: false });
      else control.enable({ emitEvent: false });
    });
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
  private sesionVigente() {
    return !this.destruido && this.auth.isSessionCurrent(this.sesion);
  }
  async cargar() {
    if (!Number.isSafeInteger(this.id) || this.id <= 0) {
      this.error.set('Documento no disponible.');
      return;
    }
    if (
      !this.sesionVigente() ||
      this.ocupado() ||
      (this.cambios() &&
        !window.confirm(
          '¿Descartar los cambios locales y abrir la última revisión?',
        ))
    )
      return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(
        this.api.abrir(this.id).pipe(timeout(15000)),
      );
      if (!this.sesionVigente()) return;
      this.anterior = r.publicado ? structuredClone(r.documento) : undefined;
      this.aplicar(r);
      this.cerrarFormulario();
      this.dialogo.set(false);
      this.eligiendoReferencia.set(null);
      await this.cargarFrame();
    } catch {
      this.error.set('No se pudo abrir la edición R12.');
    } finally {
      this.ocupado.set(false);
    }
  }
  private aplicar(r: EditorialR12) {
    if (!r.documento?.hojas?.length || !r.revision)
      throw new Error('Documento inválido');
    this.documento.set(structuredClone(r.documento));
    this.revision.set(r.revision);
    this.publicado.set(r.publicado);
    this.cambios.set(false);
    this.conflicto.set(false);
    this.seleccion.set(null);
    this.problemas.set(incidenciasEditoriales(r.documento, this.anterior));
  }

  @HostListener('window:message', ['$event'])
  recibir(e: MessageEvent) {
    const m = e.data;
    const doc = this.documento();
    if (
      !this.sesionVigente() ||
      !doc ||
      !this.instanciaPrevia ||
      !this.previa() ||
      e.origin !== 'null' ||
      e.source !== this.framePrevia()?.nativeElement.contentWindow ||
      m?.instance !== this.instanciaPrevia ||
      this.revisionPrevia !== this.revision()
    )
      return;
    if (m.type === 'r12-navegacion') {
      if (m.accion === 'volver')
        void this.router.navigate(['/app/documentacion'], {
          queryParams: this.parametrosLista,
        });
      // No hay contexto PDF en una revisión privada.
      return;
    }
    if (m.type === 'r12-apariencia' && isAppearancePreference(m.preferencia)) {
      this.appearance.setPreference(m.preferencia);
      return;
    }
    if (m.type !== 'r12-editor' || m.revision !== this.revision()) return;
    if (posicionValida(doc, m.posicion)) {
      this.posicion = m.posicion;
      this.hoja.set(m.posicion.hoja);
    }
    if (this.modo() !== 'edicion' || this.ocupado() || this.conflicto()) return;
    if (m.accion === 'abrir' && objetivoValido(doc, m.objetivo))
      this.abrir(m.objetivo);
    else if (
      m.accion === 'subrayados' &&
      Number.isSafeInteger(m.hoja) &&
      m.hoja === this.hoja() &&
      !this.formulario()
    )
      this.listaSub.set(true);
    else if (m.accion === 'sin-seleccion')
      this.aviso.set('Selecciona un fragmento de texto dentro de un bloque.');
    else if (
      (m.accion === 'seleccion' || m.accion === 'subrayar') &&
      seleccionValida(doc, m.seleccion)
    ) {
      const ref = referenciaSeleccion(doc, m.seleccion);
      if (!ref) {
        this.error.set(
          'Selecciona un literal más amplio: esta aparición no se puede identificar de forma inequívoca.',
        );
        return;
      }
      this.seleccion.set(m.seleccion);
      const i = this.eligiendoReferencia();
      if (i !== null && this.formulario()) {
        if (m.seleccion.hoja !== this.formulario()!.hoja) {
          this.error.set(
            'Selecciona un fragmento de la misma hoja que el elemento editado.',
          );
          return;
        }
        this.formulario()!.refs[i] = ref;
        this.eligiendoReferencia.set(null);
        this.dialogo.set(true);
        this.marcar();
      } else if (m.accion === 'subrayar' && !this.formulario()) {
        this.agregar('sub', m.seleccion.hoja);
      } else {
        this.aviso.set(
          'Fragmento seleccionado. Puedes utilizarlo al editar una referencia.',
        );
      }
    }
  }

  async cambiarModo(modo: 'edicion' | 'alumno') {
    if (
      this.modo() === modo ||
      this.ocupado() ||
      this.cambios() ||
      this.conflicto() ||
      this.formulario()
    )
      return;
    this.modo.set(modo);
    this.ocupado.set(true);
    try {
      await this.cargarFrame();
    } finally {
      this.ocupado.set(false);
    }
  }

  async cargarFrame() {
    if (!this.sesionVigente() || this.conflicto()) return;
    this.cerrarPrevia();
    try {
      const html = await firstValueFrom(
        this.api.previa(this.id).pipe(timeout(15000)),
      );
      if (!this.sesionVigente()) return;
      const revision = new DOMParser()
        .parseFromString(html, 'text/html')
        .querySelector('meta[name="tf-librillo-contenido"]')
        ?.getAttribute('content');
      if (revision !== this.revision()) {
        this.conflicto.set(true);
        this.error.set(
          'La revisión del borrador ha cambiado. Tus cambios siguen aquí.',
        );
        this.cerrarPrevia();
        return;
      }
      const logoR12 = await logoR12Estudio(
        this.configCampus.appConfig().logoUrl,
      );
      if (!this.sesionVigente() || revision !== this.revision()) return;
      const instance = crypto.randomUUID();
      const config = { origin: location.origin, instance };
      const page = adaptarSeleccionEditorial(
        prepararDocumentoEstudio(
          html,
          { tipo: 'librillo', documentoId: this.id },
          {
            ...config,
            edition: 'R12',
            drafts: {},
            apariencia: aparienciaEstudio(this.appearance.preference()),
            preview: true,
            logoR12,
            pagina: this.posicion.hoja + 1,
          },
        ),
        {
          ...config,
          revision,
          editar: this.modo() === 'edicion',
          posicion: this.posicion,
        },
      );
      this.cerrarPrevia();
      this.instanciaPrevia = instance;
      this.revisionPrevia = revision;
      this.url = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
      this.previa.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.url));
    } catch {
      this.cerrarPrevia();
      this.error.set(
        'No se pudo abrir la hoja. Tus cambios guardados permanecen en el servidor.',
      );
    }
  }
  private cerrarPrevia() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
    this.instanciaPrevia = undefined;
    this.revisionPrevia = undefined;
    this.previa.set(null);
  }
  tituloFormulario(f: Formulario) {
    return (
      (f.nuevo ? 'Añadir ' : 'Editar ') +
      nombres[f.tipo].toLowerCase() +
      (f.nuevo ? '' : ' ' + (f.indice + 1)) +
      ' · Hoja ' +
      (f.hoja + 1)
    );
  }
  abrir(objetivo: ObjetivoEditorial) {
    if (this.formulario() || this.conflicto() || this.ocupado()) return;
    const doc = this.documento();
    if (!doc || !objetivoValido(doc, objetivo)) return;
    const h = doc.hojas[objetivo.hoja],
      { tipo, indice } = objetivo;
    const ejercicio = ['test', 'cards', 'datos'].includes(tipo)
      ? structuredClone(h[tipo as 'test' | 'cards' | 'datos']![indice])
      : { ev: [] };
    const sub = tipo === 'sub' ? h.sub[indice] : undefined;
    this.iniciarFormulario({
      ...objetivo,
      texto: tipo === 'bloques' ? h.bloques[indice][1] : '',
      ejercicio,
      refs: sub
        ? [structuredClone(sub.slice(1) as ReferenciaR12)]
        : ejercicio.ev,
      dificultad: sub?.[0] ?? ejercicio.d ?? 2,
      posicion: this.posicionFormulario(objetivo.hoja),
    });
    this.listaSub.set(false);
    this.dialogo.set(true);
    this.error.set('');
  }
  agregar(tipo = this.tipoAgregar(), hoja = this.hoja()) {
    const h = this.documento()?.hojas[hoja];
    if (!h || this.formulario() || this.conflicto() || this.ocupado()) return;
    const s = this.seleccion(),
      ref = s?.hoja === hoja ? referenciaSeleccion(this.documento()!, s) : null;
    const ev: ReferenciaR12[] = ref ? [ref] : [];
    const ejercicio: EjercicioR12 =
      tipo === 'test'
        ? { q: '', o: ['', '', '', ''], exp: '', trampa: '', d: 2, ev }
        : tipo === 'cards'
          ? { f: '', b: '', d: 2, ev }
          : { q: '', v: '', g: 'c', alt: [], ev };
    this.iniciarFormulario({
      hoja,
      tipo,
      indice: h[tipo]?.length ?? 0,
      nuevo: true,
      texto: '',
      ejercicio,
      dificultad: 2,
      refs: tipo === 'sub' ? [ref ?? ''] : ev,
      posicion: this.posicionFormulario(hoja),
    });
    this.dialogo.set(true);
    this.marcar();
  }
  agregarAlternativa(f: Formulario) {
    (f.ejercicio.alt ??= []).push('');
    this.marcar();
  }
  private posicionFormulario(hoja: number): PosicionEditorial {
    return this.posicion.hoja === hoja
      ? { ...this.posicion }
      : { hoja, desplazamiento: 0 };
  }
  private iniciarFormulario(f: Formulario) {
    this.formularioCambios?.unsubscribe();
    if (f.tipo === 'test') f.pregunta = preguntaControl(f.ejercicio);
    if (f.tipo === 'cards') f.tarjeta = tarjetaControl(f.ejercicio);
    const control: AbstractControl | undefined = f.pregunta ?? f.tarjeta;
    this.formularioCambios = control?.valueChanges.subscribe(() => {
      this.marcar();
      this.cdr.markForCheck();
    });
    this.formulario.set(f);
  }
  private cerrarFormulario() {
    this.formularioCambios?.unsubscribe();
    this.formularioCambios = undefined;
    this.formulario.set(null);
  }
  errorMaterial(f: Formulario): string {
    if (f.pregunta) {
      const { enunciado, respuestas, correcta } = f.pregunta.getRawValue();
      if (!enunciado?.trim()) return 'Completa el enunciado.';
      if (respuestas.length < 2 || respuestas.length > 8)
        return 'La pregunta debe tener entre 2 y 8 opciones.';
      if (respuestas.some((r) => !r?.trim()))
        return 'Completa todas las opciones.';
      if (
        correcta === null ||
        !Number.isInteger(correcta) ||
        correcta < 0 ||
        correcta >= respuestas.length
      )
        return 'Selecciona la opción correcta.';
    }
    if (f.tarjeta) {
      const { anverso, reverso } = f.tarjeta.getRawValue();
      if (!anverso?.trim() || !reverso?.trim())
        return 'Completa el anverso y el reverso.';
    }
    if ((f.pregunta || f.tarjeta) && ![1, 2, 3].includes(f.dificultad))
      return 'Selecciona una dificultad.';
    return '';
  }
  marcar() {
    this.cambios.set(true);
    this.aviso.set('');
    this.copia.set('');
  }
  cancelar() {
    if (this.ocupado()) return;
    if (this.cambios() && !window.confirm('¿Descartar esta edición local?'))
      return;
    this.cerrarFormulario();
    this.dialogo.set(false);
    this.eligiendoReferencia.set(null);
    this.cambios.set(false);
    if (!this.conflicto()) this.error.set('');
    this.copia.set('');
    requestAnimationFrame(() => this.framePrevia()?.nativeElement.focus());
  }
  referencia(ref: ReferenciaR12) {
    return typeof ref === 'string' ? ref : ref[0];
  }
  bloqueReferencia(ref: ReferenciaR12) {
    return Array.isArray(ref) && typeof ref[1] === 'number' ? ref[1] : -1;
  }
  ultimaReferencia(ref: ReferenciaR12) {
    return Array.isArray(ref) && ref[2] === true;
  }
  cambiarReferencia(refs: ReferenciaR12[], i: number, texto: string) {
    const ref = refs[i];
    refs[i] =
      typeof ref === 'string'
        ? texto
        : ([texto, ...ref.slice(1)] as ReferenciaR12);
    this.marcar();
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
  usarSeleccion(i: number) {
    const f = this.formulario(),
      s = this.seleccion(),
      doc = this.documento();
    if (!f || !doc || this.conflicto()) return;
    if (s && s.hoja === f.hoja) {
      const ref = referenciaSeleccion(doc, s);
      if (ref) {
        f.refs[i] = ref;
        this.marcar();
        return;
      }
    }
    this.seleccionarReferencia(i);
  }
  seleccionarReferencia(i: number) {
    this.eligiendoReferencia.set(i);
    this.dialogo.set(false);
  }
  volverFormulario() {
    this.eligiendoReferencia.set(null);
    this.dialogo.set(true);
  }
  referenciaIncorrecta(f: Formulario, i: number) {
    const h = this.documento()?.hojas[f.hoja];
    if (!h) return true;
    const ref = f.refs[i],
      txt = this.referencia(ref),
      b = this.bloqueReferencia(ref);
    return (
      !txt ||
      !h.bloques.some(
        (bloque, j) => (b < 0 || j === b) && bloque[1].includes(txt),
      )
    );
  }
  private documentoLocal(): DocumentoR12 | null {
    const origen = this.documento();
    if (!origen) return null;
    const doc = structuredClone(origen),
      f = this.formulario();
    if (!f) return doc;
    const h = doc.hojas[f.hoja];
    if (f.tipo === 'bloques') h.bloques[f.indice][1] = f.texto;
    else if (f.tipo === 'sub') {
      const ref = f.refs[0] ?? '';
      h.sub[f.indice] = [
        f.dificultad,
        ...(Array.isArray(ref) ? ref : [ref]),
      ] as (typeof h.sub)[number];
    } else {
      const e = structuredClone(f.ejercicio);
      if (f.pregunta) {
        const pregunta = f.pregunta.getRawValue();
        e.q = pregunta.enunciado ?? '';
        e.o = pregunta.respuestas.map((r) => r ?? '');
        // En una copia de rescate, no inventar una respuesta correcta.
        if (pregunta.correcta !== null) e.ok = pregunta.correcta;
        else delete e.ok;
        if (pregunta.solucion !== null) e.exp = pregunta.solucion;
      }
      if (f.tarjeta) {
        const tarjeta = f.tarjeta.getRawValue();
        e.f = tarjeta.anverso ?? '';
        e.b = tarjeta.reverso ?? '';
      }
      e.ev = structuredClone(f.refs);
      if (f.tipo !== 'datos') e.d = f.dificultad;
      (h[f.tipo] ??= [])[f.indice] = e;
    }
    return doc;
  }
  verificar() {
    const doc = this.documentoLocal();
    if (!doc) return false;
    const problemas = incidenciasEditoriales(doc, this.anterior);
    this.problemas.set(problemas);
    this.aviso.set(problemas.length ? '' : 'Comprobación correcta.');
    this.error.set(
      problemas.length
        ? 'Hay referencias o respuestas que necesitan revisión.'
        : '',
    );
    return !problemas.length;
  }
  copiar() {
    const doc = this.documentoLocal();
    if (!doc) return;
    this.copia.set(JSON.stringify(doc, null, 2));
  }
  async guardar(accion: 'borrador' | 'publicar') {
    const doc = this.documentoLocal();
    if (!doc || this.ocupado() || this.conflicto() || !this.sesionVigente())
      return;
    const f = this.formulario();
    if (accion === 'publicar' && (f || !this.verificar())) return;
    if (f && this.errorMaterial(f)) {
      this.error.set(this.errorMaterial(f));
      return;
    }
    // El borrador puede contener referencias afectadas para repararlas después,
    // pero la API exige una estructura válida y literales no vacíos.
    if (this.formulario()?.refs.some((r) => !this.referencia(r))) {
      this.error.set(
        'Completa o retira los fragmentos vacíos antes de guardar.',
      );
      return;
    }
    this.ocupado.set(true);
    this.error.set('');
    try {
      const respuesta = await firstValueFrom(
        this.api
          .guardar(this.id, doc, this.revision(), accion)
          .pipe(timeout(15000)),
      );
      if (!this.sesionVigente()) return;
      if (accion === 'publicar')
        this.anterior = structuredClone(respuesta.documento);
      this.aplicar(respuesta);
      if (f) {
        this.posicion = f.posicion;
        this.hoja.set(f.hoja);
      }
      this.cerrarFormulario();
      this.dialogo.set(false);
      this.eligiendoReferencia.set(null);
      this.copia.set('');
      this.aviso.set(
        accion === 'publicar' ? 'Cambios publicados.' : 'Borrador guardado.',
      );
      await this.cargarFrame();
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 409) {
        this.conflicto.set(true);
        this.error.set(
          'Otra persona ha cambiado esta edición. Tus cambios siguen aquí; cópialos antes de recargar.',
        );
      } else {
        const enlaces =
          e instanceof HttpErrorResponse ? e.error?.enlaces : null;
        if (Array.isArray(enlaces)) {
          const incidencias: IncidenciaEditorial[] = enlaces.flatMap(
            (ruta: unknown) => {
              if (typeof ruta !== 'string') return [];
              const m =
                /^hojas\.(\d+)\.(test|cards|datos|sub|bloques)\.(\d+)/.exec(
                  ruta,
                );
              if (!m) return [];
              const o = {
                hoja: Number(m[1]),
                tipo: m[2] as TipoEditorial,
                indice: Number(m[3]),
              };
              return objetivoValido(doc, o)
                ? [{ ...o, mensaje: 'Referencia afectada: ' + ruta }]
                : [];
            },
          );
          this.problemas.set(incidencias);
        }
        this.error.set(
          'No se pudieron guardar los cambios. Revisa las referencias y vuelve a intentarlo.',
        );
      }
    } finally {
      this.ocupado.set(false);
    }
  }
}
