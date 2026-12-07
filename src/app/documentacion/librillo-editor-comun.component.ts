import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormArray, FormControl, FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, timeout } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { EstudioWorkspaceComponent } from '../estudio/estudio-workspace.component';
import { RectanguloPdf } from '../estudio/previa/librillo-pdf-api.service';
import { AuthService } from '../services/auth.service';
import { FormularioPreguntaComponent } from '../shared/formularios-material/formulario-pregunta.component';
import { FormularioFlashcardComponent } from '../shared/formularios-material/formulario-flashcard.component';
import {
  CampoDictadoMaterial,
  DictadoMaterialComponent,
} from '../shared/formularios-material/dictado-material.component';
import { parametrosListaDocumentacion } from './documentation-list-state';
import {
  AnclaMaterial,
  ContenidoMaterial,
  ItemMaterialDoc,
  LibrilloMaterialEditorService,
  MarcaMaterialDoc,
  MaterialDoc,
  TipoMaterialDoc,
  TipoMarca,
} from './librillo-material-editor.service';

type Tipo = TipoMaterialDoc | 'marca';
const VACIO: MaterialDoc = { items: [], marcas: [] };
const etiquetas: Record<Tipo, string> = {
  test: 'Pregunta',
  cards: 'Flashcard',
  datos: 'Dato clave',
  marca: 'Marca',
};
type Borrador = {
  tipo: Tipo;
  id?: string;
  claveEvaluacion?: string;
  contenido: ContenidoMaterial;
  anclas: AnclaMaterial[];
  q: FormControl<string | null>;
  exp: FormControl<string | null>;
  opciones: FormArray<FormControl<string | null>>;
  ok: FormControl<number | null>;
  f: FormControl<string | null>;
  b: FormControl<string | null>;
  marca: TipoMarca;
  color: string;
  dificultad: number;
  alternativas: string;
};

@Component({
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    ButtonModule,
    DialogModule,
    InputTextModule,
    InputTextareaModule,
    EstudioWorkspaceComponent,
    FormularioPreguntaComponent,
    FormularioFlashcardComponent,
    DictadoMaterialComponent,
  ],
  templateUrl: './librillo-editor-comun.component.html',
  styleUrls: [
    './librillo-r12-editor.component.scss',
    './librillo-editor-comun.component.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'editor-librillo-r12' },
})
export class LibrilloEditorComunComponent {
  private readonly api = inject(LibrilloMaterialEditorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly sesion = this.auth.sessionSnapshot();
  private readonly workspace = viewChild(EstudioWorkspaceComponent);
  readonly id = Number(this.route.snapshot.paramMap.get('documentoId'));
  readonly parametrosLista = parametrosListaDocumentacion(
    this.route.snapshot.queryParamMap,
  );
  readonly parametrosLegacy = { ...this.parametrosLista, legacy: 1 };
  readonly etiquetas = etiquetas;
  readonly titulo = computed(
    () => this.workspace()?.titulo() || 'Documento ' + this.id,
  );
  readonly revisionPdf = signal('');
  readonly revision = signal('');
  readonly material = signal<MaterialDoc>(VACIO);
  readonly publicado = signal(true);
  readonly modo = signal<'borrador' | 'publicada'>('borrador');
  readonly tipo = signal<Tipo>('test');
  readonly seleccion = signal<AnclaMaterial | null>(null);
  readonly formulario = signal<Borrador | null>(null);
  readonly dialogo = signal(false);
  readonly lista = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly errorFormulario = signal('');
  readonly conflicto = signal(false);
  readonly aviso = signal('');
  readonly eligiendoReferencia = signal(false);
  private destruido = false;
  private carga = 0;
  constructor() {
    this.destroy.onDestroy(() => {
      this.destruido = true;
      this.carga++;
    });
    this.auth.currentIdentity$
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        if (!this.vigente()) {
          this.conflicto.set(true);
          this.error.set(
            'La sesión ha cambiado. Los cambios no se han publicado.',
          );
        }
      });
  }
  private vigente() {
    return !this.destruido && this.auth.isSessionCurrent(this.sesion);
  }
  private pedir<T>(o: import('rxjs').Observable<T>) {
    return firstValueFrom(
      o.pipe(timeout(20000), takeUntilDestroyed(this.destroy)),
    );
  }
  async edicionCargada(e: { doc: number; revision: string }) {
    if (
      e.doc !== this.id ||
      !this.vigente() ||
      (e.revision === this.revisionPdf() && this.revision())
    )
      return;
    if (this.revisionPdf() && this.revisionPdf() !== e.revision) {
      this.conflicto.set(true);
      this.error.set(
        'El archivo PDF ha cambiado. Recarga el editor antes de modificar referencias.',
      );
      return;
    }
    this.revisionPdf.set(e.revision);
    await this.cargarEditorial();
  }
  async cargarEditorial() {
    const sha = this.revisionPdf();
    if (!sha || !this.vigente()) return;
    const carga = ++this.carga;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const datos = await this.pedir(this.api.editor(this.id, sha));
      if (carga !== this.carga || !this.vigente()) return;
      this.material.set(datos.material);
      this.revision.set(datos.revision);
      this.publicado.set(datos.publicado);
      this.conflicto.set(false);
    } catch (e) {
      if (carga === this.carga && this.vigente())
        this.error.set(this.mensaje(e));
    } finally {
      if (carga === this.carga && this.vigente()) this.ocupado.set(false);
    }
  }
  recibirSeleccion(s: {
    pagina: number;
    rectangulos: RectanguloPdf[];
    fragmento?: string;
  }) {
    if (
      this.modo() !== 'borrador' ||
      !this.revisionPdf() ||
      this.conflicto() ||
      !this.vigente()
    )
      return;
    const ancla: AnclaMaterial = {
      formato: 'pdf',
      revision: this.revisionPdf(),
      pagina: s.pagina,
      rectangulos: s.rectangulos,
      ...(s.fragmento ? { texto: s.fragmento } : {}),
    };
    this.seleccion.set(ancla);
    const f = this.formulario();
    if (f && this.eligiendoReferencia()) {
      f.anclas = f.tipo === 'marca' ? [ancla] : [...f.anclas, ancla];
      this.formulario.set({ ...f });
      this.eligiendoReferencia.set(false);
      this.dialogo.set(true);
    } else
      this.aviso.set('Referencia seleccionada en página ' + s.pagina + '.');
  }
  agregar() {
    if (this.ocupado() || this.conflicto() || !this.revision()) return;
    const ancla = this.seleccion();
    if (this.tipo() === 'marca' && !ancla) {
      this.aviso.set(
        'Selecciona primero una zona del PDF y pulsa Usar selección.',
      );
      return;
    }
    this.abrir({ tipo: this.tipo(), anclas: ancla ? [ancla] : [] });
  }
  editarItem(e: { tipo: Tipo; id: string }) {
    if (this.modo() !== 'borrador' || this.ocupado() || this.conflicto())
      return;
    this.lista.set(false);
    if (e.tipo === 'marca') {
      const m = this.material().marcas.find((x) => x.id === e.id);
      if (m)
        this.abrir({
          tipo: 'marca',
          id: m.id,
          anclas: [m.ancla],
          marca: m.tipo,
          color: m.color,
          dificultad: m.d,
        });
      else
        this.aviso.set(
          'Esta marca pertenece a las referencias anteriores. Puedes administrarlas en Vínculos existentes.',
        );
      return;
    }
    const item = this.material().items.find(
      (x) => x.id === e.id || x.claveEvaluacion === e.id,
    );
    if (item) this.abrir({ ...item });
    else
      this.aviso.set(
        'El material anterior conserva su editor de origen y no se duplica.',
      );
  }
  private abrir(x: {
    tipo: Tipo;
    id?: string;
    claveEvaluacion?: string;
    contenido?: ContenidoMaterial;
    anclas: AnclaMaterial[];
    marca?: TipoMarca;
    color?: string;
    dificultad?: number;
  }) {
    const c = x.contenido ?? {};
    const control = (v?: string) => new FormControl<string | null>(v ?? '');
    this.formulario.set({
      tipo: x.tipo,
      id: x.id,
      claveEvaluacion: x.claveEvaluacion,
      contenido: { ...c },
      anclas: structuredClone(x.anclas),
      q: control(c.q),
      exp: control(c.exp),
      opciones: new FormArray((c.o ?? ['', '', '', '']).map(control)),
      ok: new FormControl<number | null>(c.ok ?? null),
      f: control(c.f),
      b: control(c.b),
      dificultad: x.dificultad ?? c.d ?? 2,
      marca: x.marca ?? 'SUGERIDO',
      color: x.color ?? '#eab308',
      alternativas: (c.alt ?? []).join('\n'),
    });
    this.errorFormulario.set('');
    this.dialogo.set(true);
  }
  camposDictado(f: Borrador): CampoDictadoMaterial[] {
    return f.tipo === 'test'
      ? [
          { etiqueta: 'Enunciado', control: f.q },
          ...f.opciones.controls.map((control, i) => ({
            etiqueta: 'Opción ' + String.fromCharCode(65 + i),
            control,
          })),
          { etiqueta: 'Explicación', control: f.exp },
        ]
      : f.tipo === 'cards'
        ? [
            { etiqueta: 'Anverso', control: f.f },
            { etiqueta: 'Reverso', control: f.b },
          ]
        : [];
  }
  elegirReferencia() {
    this.eligiendoReferencia.set(true);
    this.dialogo.set(false);
    this.aviso.set('Selecciona una zona y pulsa Usar selección.');
  }
  quitarAncla(i: number) {
    const f = this.formulario();
    if (!f) return;
    this.formulario.set({ ...f, anclas: f.anclas.filter((_, j) => j !== i) });
  }
  textoAncla(a: AnclaMaterial) {
    return a.formato === 'pdf'
      ? 'PDF · Página ' +
          a.pagina +
          (a.texto ? ' · ' + a.texto : ' · Zona seleccionada')
      : 'R12 · Hoja ' + a.hoja;
  }
  tituloItem(i: ItemMaterialDoc) {
    return i.contenido.q || i.contenido.f || etiquetas[i.tipo];
  }
  private convertir(f: Borrador): ItemMaterialDoc | MarcaMaterialDoc | null {
    if (f.tipo === 'marca') {
      if (f.anclas.length !== 1) {
        this.errorFormulario.set(
          'Una marca requiere exactamente una referencia.',
        );
        return null;
      }
      return {
        ...(f.id ? { id: f.id } : {}),
        tipo: f.marca,
        ancla: f.anclas[0],
        color: f.color,
        d: f.dificultad,
      };
    }
    const texto = (v: string | null | undefined) => (v ?? '').trim();
    let contenido: ContenidoMaterial;
    if (f.tipo === 'test') {
      const q = texto(f.q.value),
        o = f.opciones.controls.map((c) => texto(c.value)),
        ok = f.ok.value;
      if (
        !q ||
        o.length < 2 ||
        o.length > 8 ||
        o.some((v) => !v) ||
        new Set(o).size !== o.length ||
        ok === null ||
        ok < 0 ||
        ok >= o.length
      ) {
        this.errorFormulario.set(
          'Completa el enunciado, las opciones distintas y la respuesta correcta.',
        );
        return null;
      }
      contenido = {
        ...f.contenido,
        q,
        o,
        ok,
        d: f.dificultad,
        exp: texto(f.exp.value),
      };
    } else if (f.tipo === 'cards') {
      const a = texto(f.f.value),
        b = texto(f.b.value);
      if (!a || !b) {
        this.errorFormulario.set('Completa anverso y reverso.');
        return null;
      }
      contenido = { ...f.contenido, f: a, b, d: f.dificultad };
    } else {
      const q = texto(f.contenido.q),
        v = texto(f.contenido.v);
      if (!q || !v) {
        this.errorFormulario.set('Completa el dato y su valor.');
        return null;
      }
      contenido = {
        ...f.contenido,
        q,
        v,
        g: f.contenido.g ?? 'c',
        alt: f.alternativas
          .split('\n')
          .map(texto)
          .filter((x) => !!x),
      };
    }
    return {
      ...(f.id ? { id: f.id } : {}),
      ...(f.claveEvaluacion ? { claveEvaluacion: f.claveEvaluacion } : {}),
      tipo: f.tipo,
      contenido,
      anclas: f.anclas,
    };
  }
  async guardarFormulario() {
    const f = this.formulario();
    if (!f || this.ocupado() || this.conflicto()) return;
    const dato = this.convertir(f);
    if (!dato) return;
    const next = structuredClone(this.material());
    if ('ancla' in dato)
      next.marcas = [
        ...next.marcas.filter((m) => m.id !== f.id || !f.id),
        dato,
      ];
    else
      next.items = [...next.items.filter((i) => i.id !== f.id || !f.id), dato];
    if (await this.guardar('borrador', next)) {
      this.cerrarFormulario();
      this.seleccion.set(null);
    }
  }
  async retirar() {
    const f = this.formulario();
    if (!f?.id) return;
    const next = structuredClone(this.material());
    if (f.tipo === 'marca')
      next.marcas = next.marcas.filter((m) => m.id !== f.id);
    else next.items = next.items.filter((i) => i.id !== f.id);
    if (await this.guardar('borrador', next)) this.cerrarFormulario();
  }
  async guardar(accion: 'borrador' | 'publicar', material = this.material()) {
    if (
      this.ocupado() ||
      this.conflicto() ||
      !this.revision() ||
      !this.vigente()
    )
      return false;
    const revision = this.revision(),
      sha = this.revisionPdf();
    this.ocupado.set(true);
    this.error.set('');
    this.errorFormulario.set('');
    try {
      const d = await this.pedir(
        this.api.guardar(this.id, sha, revision, accion, material),
      );
      if (!this.vigente() || sha !== this.revisionPdf()) return false;
      this.material.set(d.material);
      this.revision.set(d.revision);
      this.publicado.set(d.publicado);
      this.aviso.set(
        accion === 'publicar' ? 'Publicado.' : 'Borrador guardado.',
      );
      void this.workspace()?.cargar();
      return true;
    } catch (e) {
      if (this.vigente()) {
        const m = this.mensaje(e);
        this.error.set(m);
        this.errorFormulario.set(m);
      }
      return false;
    } finally {
      if (this.vigente()) this.ocupado.set(false);
    }
  }
  private mensaje(e: unknown) {
    if (e instanceof HttpErrorResponse && e.status === 409) {
      this.conflicto.set(true);
      return 'Otra sesión o una revisión nueva ha modificado el documento. Tus cambios siguen en el formulario; no se han sobrescrito.';
    }
    return 'No se pudo completar la operación editorial.';
  }
  verificar() {
    const anclas = [
      ...this.material().items.flatMap((i) => i.anclas),
      ...this.material().marcas.map((m) => m.ancla),
    ];
    const anteriores = anclas.filter(
      (a) => a.formato === 'pdf' && a.revision !== this.revisionPdf(),
    ).length;
    this.aviso.set(
      anteriores
        ? anteriores +
            ' referencia(s) pertenecen a otra revisión del PDF. Compruébalas antes de publicar.'
        : 'Las referencias pertenecen a las revisiones conocidas del documento.',
    );
  }
  recargar() {
    if (this.formulario()) return;
    this.revisionPdf.set('');
    this.revision.set('');
    this.seleccion.set(null);
    this.conflicto.set(false);
    void this.workspace()?.cargar();
  }
  cambioDialogo(visible: boolean) {
    if (!visible && !this.eligiendoReferencia() && !this.ocupado())
      this.cerrarFormulario();
  }
  copiaLocal() {
    const f = this.formulario();
    return f
      ? JSON.stringify(
          {
            tipo: f.tipo,
            id: f.id,
            anclas: f.anclas,
            contenido: {
              ...f.contenido,
              q: f.q.value,
              o: f.opciones.getRawValue(),
              ok: f.ok.value,
              exp: f.exp.value,
              f: f.f.value,
              b: f.b.value,
              d: f.dificultad,
            },
            marca: f.marca,
            color: f.color,
            alternativas: f.alternativas,
          },
          null,
          2,
        )
      : '';
  }
  cerrarFormulario() {
    this.dialogo.set(false);
    this.formulario.set(null);
    this.eligiendoReferencia.set(false);
    this.errorFormulario.set('');
  }
  cancelarReferencia() {
    this.eligiendoReferencia.set(false);
    if (this.formulario()) this.dialogo.set(true);
  }
  vista(m: 'borrador' | 'publicada') {
    if (this.formulario() || this.ocupado()) return;
    this.modo.set(m);
    this.seleccion.set(null);
  }
  volver() {
    if (this.confirmarSalida())
      void this.router.navigate(['/app/documentacion'], {
        queryParams: this.parametrosLista,
      });
  }
  confirmarSalida() {
    return (
      !this.formulario() ||
      window.confirm('Hay un formulario sin guardar. ¿Salir del editor?')
    );
  }
  @HostListener('window:beforeunload', ['$event'])
  antesDeSalir(e: BeforeUnloadEvent) {
    if (this.formulario()) {
      e.preventDefault();
      e.returnValue = '';
    }
  }
}
