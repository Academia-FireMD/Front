import type {
  DocumentoR12,
  HojaR12,
  ReferenciaR12,
} from './librillo-r12-editor.service';

export type TipoEditorial = 'bloques' | 'test' | 'cards' | 'datos' | 'sub';
export interface ObjetivoEditorial {
  hoja: number;
  tipo: TipoEditorial;
  indice: number;
}
export interface SeleccionEditorial {
  hoja: number;
  bloque: number;
  inicio: number;
  fin: number;
}
export interface PosicionEditorial {
  hoja: number;
  desplazamiento: number;
}
export interface IncidenciaEditorial extends ObjetivoEditorial {
  mensaje: string;
}

const tipos = ['bloques', 'test', 'cards', 'datos', 'sub'] as const;
const entero = (n: unknown): n is number =>
  Number.isSafeInteger(n) && Number(n) >= 0;

export function objetivoValido(
  doc: DocumentoR12,
  x: unknown,
): x is ObjetivoEditorial {
  const v = x as ObjetivoEditorial | null;
  return (
    !!v &&
    entero(v.hoja) &&
    entero(v.indice) &&
    tipos.includes(v.tipo) &&
    v.indice < (doc.hojas[v.hoja]?.[v.tipo]?.length ?? 0)
  );
}

export function seleccionValida(
  doc: DocumentoR12,
  x: unknown,
): x is SeleccionEditorial {
  const s = x as SeleccionEditorial | null;
  if (!s || ![s.hoja, s.bloque, s.inicio, s.fin].every(entero)) return false;
  const texto = doc.hojas[s.hoja]?.bloques[s.bloque]?.[1];
  return typeof texto === 'string' && s.inicio < s.fin && s.fin <= texto.length;
}

export function posicionValida(
  doc: DocumentoR12,
  x: unknown,
): x is PosicionEditorial {
  const p = x as PosicionEditorial | null;
  return (
    !!p &&
    entero(p.hoja) &&
    p.hoja < doc.hojas.length &&
    typeof p.desplazamiento === 'number' &&
    Number.isFinite(p.desplazamiento) &&
    Math.abs(p.desplazamiento) <= 1e8
  );
}

/** Mismo contrato literal/bloque/última que el motor y el servidor. */
export function localizarEditorial(hoja: HojaR12, ref: ReferenciaR12) {
  const [literal, bloque, ultima] = Array.isArray(ref) ? ref : [ref, -1, false];
  if (!literal) return null;
  for (const [b, [, texto]] of hoja.bloques.entries()) {
    if (bloque != null && bloque >= 0 && b !== bloque) continue;
    const inicio = ultima ? texto.lastIndexOf(literal) : texto.indexOf(literal);
    if (inicio >= 0) return { bloque: b, inicio, fin: inicio + literal.length };
  }
  return null;
}

/** Una selección intermedia repetida no puede representarse con el contrato R12. */
export function referenciaSeleccion(
  doc: DocumentoR12,
  s: SeleccionEditorial,
): ReferenciaR12 | null {
  if (!seleccionValida(doc, s)) return null;
  const texto = doc.hojas[s.hoja].bloques[s.bloque][1];
  const literal = texto.slice(s.inicio, s.fin);
  if (!literal.trim()) return null;
  if (texto.indexOf(literal) === s.inicio) return [literal, s.bloque, false];
  if (texto.lastIndexOf(literal) === s.inicio) return [literal, s.bloque, true];
  return null;
}

export function incidenciasEditoriales(
  doc: DocumentoR12,
  anterior?: DocumentoR12,
): IncidenciaEditorial[] {
  const problemas: IncidenciaEditorial[] = [];
  for (const [hi, h] of doc.hojas.entries()) {
    const previa = anterior?.hojas[hi];
    const revisar = (
      ref: ReferenciaR12,
      original: ReferenciaR12 | undefined,
      objetivo: ObjetivoEditorial,
      nombre: string,
    ) => {
      const local = localizarEditorial(h, ref);
      const antes =
        previa &&
        original !== undefined &&
        JSON.stringify(ref) === JSON.stringify(original)
          ? localizarEditorial(previa, original)
          : null;
      const literal = typeof ref === 'string' ? ref : ref[0];
      const texto = local && h.bloques[local.bloque][1];
      if (
        !local ||
        (antes &&
          (antes.bloque !== local.bloque ||
            (texto &&
              texto !== previa!.bloques[antes.bloque][1] &&
              texto.indexOf(literal) !== texto.lastIndexOf(literal))))
      )
        problemas.push({
          ...objetivo,
          mensaje: nombre + ': el literal no se localiza de forma inequívoca.',
        });
    };
    for (const tipo of ['test', 'cards', 'datos'] as const) {
      h[tipo]?.forEach((e, indice) => {
        const objetivo = { hoja: hi, tipo, indice };
        e.ev.forEach((r, j) =>
          revisar(
            r,
            previa?.[tipo]?.[indice]?.ev[j],
            objetivo,
            'Fragmento ' + (j + 1),
          ),
        );
        if (
          tipo === 'test' &&
          (!e.o ||
            e.o.length < 2 ||
            e.o.length > 8 ||
            !entero(e.ok) ||
            e.ok >= e.o.length)
        )
          problemas.push({
            ...objetivo,
            mensaje: 'Revisa las opciones y la respuesta correcta.',
          });
      });
    }
    h.sub.forEach((s, indice) =>
      revisar(
        s.slice(1) as ReferenciaR12,
        previa?.sub[indice]?.slice(1) as ReferenciaR12 | undefined,
        { hoja: hi, tipo: 'sub', indice },
        'Subrayado',
      ),
    );
  }
  return problemas;
}

/** Adaptador exclusivo del editor: no interpreta contenido ni transmite credenciales.
 * Se ejecuta dentro de TF_BOOT para consultar los índices fuente, nunca el orden visual.
 * El modo alumno instala solo el seguimiento de navegación, sin marcas ni interceptores.
 */
export function adaptarSeleccionEditorial(
  html: string,
  config: {
    instance: string;
    revision: string;
    origin: string;
    editar: boolean;
    soloMaterial?: boolean;
    versionMotor?: number;
    posicion: PosicionEditorial;
  },
): string {
  const ancla = 'vozInit();\n};';
  if (!html.includes(ancla))
    throw new Error('Motor editorial R12 no disponible');
  const datos = JSON.stringify(config).replaceAll('<', '\\u003c');
  return html.replace(
    ancla,
    () => `vozInit();
(function editorR12(cfg) {
  const enviar = (accion, datos = {}) => parent.postMessage({instance:cfg.instance, revision:cfg.revision, versionMotor:cfg.versionMotor, type:'r12-editor', accion, ...datos}, cfg.origin);
  const sc = $('#pText');
  const posicion = () => ({hoja:S.hoja, desplazamiento:sc.scrollTop - SH[S.hoja].sec.offsetTop});
  let timer;
  const informar = () => enviar('posicion', {posicion:posicion()});
  sc.addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(informar, 70); }, {passive:true});
  // El motor ya ha renderizado las hojas y registrado su ancla de lectura.
  // Restauramos antes de que un usuario pueda elegir otra hoja.
  const restaurar = () => {
    goHoja(cfg.posicion.hoja, false);
    if (sc.clientHeight) {
      navJump(SH[S.hoja].sec.offsetTop + cfg.posicion.desplazamiento); navAnchor();
    }
    informar();
  };
  const observar = new MutationObserver(() => { informar(); if (cfg.editar) montar(); });
  observar.observe($('#hojaSel'), {childList:true});
  if (!cfg.editar) { restaurar(); return; }
  document.documentElement.classList.add('r12-editorial');
  const estilo = document.createElement('style');
  estilo.textContent = '.r12-editorial #selbar{display:none!important}.r12-editorial .editorial-btn{font:inherit;font-size:12px;line-height:1.2;min-height:32px;color:var(--campus-acento,currentColor);background:transparent;border:1px solid currentColor;border-radius:6px;padding:4px 8px;cursor:pointer}.r12-editorial .editorial-tools{display:flex;gap:4px;flex-wrap:wrap;align-items:center}.r12-editorial .editorial-activo{outline:1px dashed var(--campus-acento,currentColor);outline-offset:3px}.r12-editorial .blk{user-select:text;-webkit-user-select:text}.r12-editorial .qmeta{flex-wrap:wrap}.r12-editorial .drw{align-items:center}';
  document.head.append(estilo);
  let bloque = 0, hojaBloque = S.hoja, sel = null;
  function boton(label, fn) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'editorial-btn'; b.textContent = label; b.setAttribute('aria-label', label.replace(/^✎ /, ''));
    b.addEventListener('pointerdown', e => { capturarSeleccion(); if (sel) e.preventDefault(); });
    b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b;
  }
  function abrir(tipo, hoja, indice) {
    enviar('abrir', {objetivo:{tipo,hoja,indice}, posicion:posicion()});
  }
  function editarObjeto(el, objeto, tipo, etiqueta) {
    if (!el || !objeto || !Number.isInteger(objeto.i) || !Number.isInteger(objeto.h)) return;
    if (el.querySelector('.editorial-btn')) return;
    if (cfg.soloMaterial) {
      const id = objeto.tfId || objeto.id;
      if (typeof id === 'string') el.append(boton(etiqueta, () => enviar('editar-item', {tipo,id})));
    } else el.append(boton(etiqueta, () => abrir(tipo, objeto.h, objeto.i)));
  }
  function montar() {
    if (hojaBloque !== S.hoja) { bloque = 0; hojaBloque=S.hoja; sel=null; }
    editarObjeto($('#ab-t .qmeta'), curQ(), 'test', '✎ Editar pregunta');
    editarObjeto($('#ab-c .qmeta'), curC(), 'cards', '✎ Editar tarjeta');
    editarObjeto($('#ab-d .qmeta'), curD()?.d, 'datos', '✎ Editar dato');
    $$('#ab-d .drw').forEach(row => editarObjeto(row, BY[row.querySelector('[data-id]')?.dataset.id], 'datos', '✎ Editar dato'));
    const herramientas = $('#tools');
    if (!herramientas || herramientas.querySelector('.editorial-tools')) return;
    const grupo = document.createElement('div'); grupo.className = 'editorial-tools'; grupo.setAttribute('aria-label','Herramientas editoriales');
    if (cfg.soloMaterial) grupo.append(boton('Usar selección', () => { if (sel) enviar('seleccion', {seleccion:sel, posicion:posicion()}); else enviar('sin-seleccion'); }));
    else grupo.append(boton('✎ Editar texto', () => abrir('bloques', hojaBloque, bloque)),
      boton('Subrayados', () => enviar('subrayados', {hoja:S.hoja, posicion:posicion()})),
      boton('Usar selección', () => { if (sel) enviar('seleccion', {seleccion:sel, posicion:posicion()}); else enviar('sin-seleccion'); }),
      boton('+ Subrayar', () => { if(sel) enviar('subrayar', {seleccion:sel, posicion:posicion()}); else enviar('sin-seleccion'); }));
    herramientas.append(grupo);
  }
  function seleccionar(el) {
    if (!el || !el.closest('.sheet')) return;
    const h = +el.closest('.sheet').dataset.h, b = +el.dataset.b;
    if (hojaBloque !== h || bloque !== b) sel=null;
    hojaBloque = h; bloque = b;
    $$('.editorial-activo').forEach(x => x.classList.remove('editorial-activo'));
    el.classList.add('editorial-activo');
  }
  const texto = $('#sheets');
  $$('.blk', texto).forEach(el => { el.tabIndex=0; });
  texto.addEventListener('focusin', e => seleccionar(e.target.closest('.blk')));
  texto.addEventListener('click', e => {
    const el = e.target.closest('.blk'); if (!el) return;
    seleccionar(el); e.stopPropagation();
  }, true);
  function capturarSeleccion() {
    const s = getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return;
    const r = s.getRangeAt(0), start = r.startContainer, el = (start.nodeType === 1 ? start : start.parentElement)?.closest('.blk');
    if (!el || !el.contains(r.endContainer)) { sel=null; return; }
    seleccionar(el);
    const literal = DOC.hojas[hojaBloque].bloques[bloque][1];
    const offset = (node, off) => {
      if (el.textContent === literal) return offIn(el,node,off);
      // Una celda DOM omite los tabuladores que forman el literal fuente.
      const cells = [...el.children].filter(x => x.classList.contains('cl'));
      const source = literal.split('\\t');
      if (source.length !== cells.length || !cells.every((c,i) => c.textContent === source[i])) return -1;
      const i = cells.findIndex(c => c.contains(node));
      return i < 0 ? -1 : source.slice(0,i).reduce((n,t) => n+t.length+1,0) + offIn(cells[i],node,off);
    };
    const a = offset(r.startContainer,r.startOffset), b = offset(r.endContainer,r.endOffset);
    sel = a >= 0 && b > a ? {hoja:hojaBloque,bloque,inicio:a,fin:b} : null;
  }
  document.addEventListener('selectionchange', capturarSeleccion);
  for (const id of ['#ab-t','#ab-c','#ab-d','#tools']) observar.observe($(id), {childList:true});
  montar(); restaurar();
})(${datos});
};`,
  );
}
