import { sustituir } from './estudio-documento.util';

// `documental` es la sección «Material del documento» que añade el lector al
// final: no es una hoja y no cuenta en «Hoja 3 de 19».
export const PUBLICAR_RESUMEN_R12 = `const publicarResumen = () => {
    const hojas = DOC.hojas.filter(h=>!h.documental).length;
    const resumen = {hoja:Math.min(S.hoja+1,hojas),hojas,contestadas:TESTS.filter(q=>!!S.ans[q.id]).length,preguntas:TESTS.length};
    void window.TF_ESTUDIO.resumenR12(resumen).catch(()=>window.TF_ESTUDIO.status('limited'));
  };`;

/** Adaptación del motor R12 del lector interactivo. La previa editorial no
 * usa estas operaciones, ni participa en el almacén del alumno. */
export function adaptarCapacidadesR12(html: string): string {
  let s = html;
  const cambiar = (antes: string, despues: string) => {
    s = sustituir(s, antes, despues);
  };
  cambiar(
    'function vozInit() {',
    `function vozCampus() {
    let seq = 0, token = 0;
    window.TF_ESTUDIO.vozR12(m => {
      if (!token || m.token !== token || !U.dict) return;
      if (typeof m.final === 'string') dictFeed(m.final);
      if (typeof m.parcial === 'string') vozPartial(m.parcial);
      if (m.estado === 'listening') vozState('listening');
      if (m.estado === 'idle') { token = 0; vozState('idle', m.razon); }
    });
    const stop = (descartar = true) => {
      if (!token) return;
      const actual = token;
      if (descartar) { token = 0; vozState('idle', 'stopped'); }
      void window.TF_ESTUDIO.capacidadR12({op:'voz-parar', token:actual, finalizar:!descartar}).catch(()=>{
        if (token === actual) { token = 0; vozState('idle','stopped'); }
      });
    };
    addEventListener('pagehide', () => stop());
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
    return {name:'campus', start() {
      if (token) return;
      const actual = token = ++seq;
      VOZ.err = ''; vozState('starting');
      void window.TF_ESTUDIO.capacidadR12({op:'voz-iniciar',token:actual}).catch(e => {
        if (token === actual) { token = 0; vozState('idle',e?.body?.razon === 'unavailable' ? 'unavailable' : 'not_granted'); }
      });
    }, stop};
  }
function vozInit() {`,
  );
  cambiar(
    'VOZ.ad = vozWeb();\n  vozClaude().then(a => { if (a) { VOZ.ad = a; if (U.dict) dictPaint(); } }).catch(() => {});',
    'VOZ.ad = vozCampus();',
  );
  cambiar(
    'function dictOpen(kind, wr) {',
    "function dictOpen(kind, wr) { if (VOZ.ad && VOZ.st !== 'idle') VOZ.ad.stop();",
  );
  cambiar(
    "if (VOZ.ad) VOZ.ad.start(); dictOpen('q');",
    "dictOpen('q'); if (VOZ.ad) VOZ.ad.start();",
  );
  cambiar(
    "if (VOZ.ad) VOZ.ad.start(); dictOpen('k');",
    "dictOpen('k'); if (VOZ.ad) VOZ.ad.start();",
  );
  cambiar(
    "if (VOZ.st === 'idle') VOZ.ad.start(); else VOZ.ad.stop();",
    "if (VOZ.st === 'idle') VOZ.ad.start(); else VOZ.ad.stop(false);",
  );
  s = s.replaceAll(
    'if (old) U.dict = null; else dictOpen(',
    "if (old) { if (VOZ.ad && VOZ.st !== 'idle') VOZ.ad.stop(); U.dict = null; } else dictOpen(",
  );
  cambiar(
    'if (i === S.hoja) return false;\n  flushNote();',
    "if (i === S.hoja) return false;\n  if (VOZ.ad && VOZ.st !== 'idle') VOZ.ad.stop();\n  flushNote();",
  );
  cambiar(
    'const k = b.dataset.k; S.ui.acc[k] = !S.ui.acc[k]; save(); renderHeads();',
    "const k = b.dataset.k; S.ui.acc[k] = !S.ui.acc[k]; if (!S.ui.acc[k] && U.dict && ((k==='m' && U.dict.kind==='q') || (k==='k' && U.dict.kind==='k'))) dictClose(); save(); renderHeads();",
  );
  cambiar(
    "const items = await navigator.clipboard.read();\n    for (const it of items) { const t = it.types.find(x => /^image\\//.test(x)); if (t) { imgAdd(new File([await it.getType(t)], 'pegada', {type: t})); return; } }",
    `const imagen = await window.TF_ESTUDIO.capacidadR12({op:'pegar-imagen'});
    if (imagen instanceof Blob) { await imgAdd(new File([imagen], 'pegada', {type:imagen.type})); return; }`,
  );
  const condicion = 'navigator.clipboard && navigator.clipboard.read ?';
  if (!s.includes(condicion)) throw new Error('Falta el botón de pegar de R12');
  s = s.replaceAll(condicion, 'window.TF_ESTUDIO.capacidadR12 ?');
  cambiar(
    "async function objBlob(o) { return o.k === 'r' ? clipPNG(o.s) : (await fetch(IMG[o.i])).blob(); }",
    `async function objBlob(o) {
      if (o.k === 'r') return clipPNG(o.s);
      const m = /^data:(image\\/(?:png|jpeg|webp|gif|bmp));base64,([A-Za-z0-9+/=]+)$/.exec(IMG[o.i] || '');
      if (!m) throw new Error('imagen');
      const raw = atob(m[2]); return new Blob([Uint8Array.from(raw, c=>c.charCodeAt(0))], {type:m[1]});
    }`,
  );
  cambiar(
    "try { const p = mk(); await navigator.clipboard.write([new ClipboardItem({'image/png': p})]); toast(okMsg); }",
    "try { await window.TF_ESTUDIO.capacidadR12({op:'copiar-imagen',blob:await mk(),nombre:name}); toast(okMsg); }",
  );
  cambiar(
    'async function downloadBlob(b, name) {',
    `async function downloadBlob(b, name) {
    if (b.type === 'image/png') return window.TF_ESTUDIO.capacidadR12({op:'descargar-png',blob:b,nombre:name});`,
  );
  cambiar(
    'await navigator.clipboard.writeText(txt); rtMsg(',
    "await window.TF_ESTUDIO.capacidadR12({op:'copiar-texto',texto:txt}); rtMsg(",
  );
  cambiar(
    'if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then',
    "if (window.TF_ESTUDIO.capacidadR12) window.TF_ESTUDIO.capacidadR12({op:'copiar-texto',texto:txt}).then",
  );
  // Las modificaciones de hoja y respuestas, incluidas las aplicadas desde el
  // perfil, pasan por saveNow. Inicializar también un documento sin borrador.
  // El indicador de recuperación no es el estado de red. Una lectura de
  // perfil al recargar una copia ya guardada no crea trabajo local pendiente.
  s = s.replace(
    " void window.TF_ESTUDIO.writeRaw('pendiente', st === 'ok' && !SY.big ? '0' : '1').catch(()=>window.TF_ESTUDIO.status('limited'));",
    '',
  );
  cambiar(
    'const saveNow = () => { clearTimeout(saveT);',
    `${PUBLICAR_RESUMEN_R12}
  const saveNow = () => { clearTimeout(saveT); publicarResumen();`,
  );
  cambiar(
    'neg: anclas.empaquetar("neg", S.neg)})); } catch (e) {} };',
    'neg: anclas.empaquetar("neg", S.neg)}), trabajoPendienteR12()); } catch (e) {} };',
  );
  cambiar(
    'const saveMeta = () => { try { almacenamiento.setItem(skey(), J(SY.meta)); } catch (e) {} };',
    `const trabajoPendienteR12 = () => {
    if (!SY.meta) return undefined;
    if (SY.meta.reiniciar || SY.meta.dirty.some(n => parteDelDocumento(n))) return '1';
    // Las preferencias globales reaparecen en cualquier revisión por su
    // propio almacén. Solo los cambios de trabajo del documento se recuperan.
    const personal = (n, d) => {
      d = obj(d);
      if (n === 'prog') return [obj(d.ans),obj(d.cards),obj(d.dat),obj(d.mya),obj(d.hist),
        Object.assign({n:0,ok:0},obj(d.doubt)),arr(d.sims),obj(d.arc),obj(d.sem)];
      if (n === 'preg') {
        const social = obj(d.soc);
        return [arr(d.myq),arr(d.myc),!!social.pub,arr(social.comp).filter(c=>c.src==='cod'),arr(social.res)];
      }
      return d;
    };
    return MAINP.some(n => partDirty(n) && J(personal(n,partGet(n))) !== J(personal(n,baseOf(n)))) ? '1' : '0';
  };
  const saveMeta = () => { try { almacenamiento.setItem(skey(), J(SY.meta), trabajoPendienteR12()); } catch (e) {} };`,
  );
  cambiar('vozInit();', 'vozInit(); publicarResumen();');
  // Aplicar la fecha más reciente, también cuando viene de la sincronización
  // remota. Una fecha retirada es un valor fechado, no una ausencia.
  cambiar(
    "if (g && typeof g.d === 'string' && (+g.at || 0) > ((S.exam && S.exam.at) || 0)) S.exam = {d: g.d, at: +g.at};",
    "if (g && typeof g.d === 'string' && (+g.at || 0) > ((S.exam && S.exam.at) || 0)) S.exam = {d:g.d,at:+g.at}; else if (S.exam) examPut();",
  );
  cambiar(
    "const g0 = S.exam; S.exam = isO(d.exam) && typeof d.exam.d === 'string' ? d.exam : null; if (S.exam && (!g0 || (S.exam.at || 0) > (g0.at || 0))) examPut();",
    `const remoto = isO(d.exam) && typeof d.exam.d === 'string' ? d.exam : null;
    S.exam = newer(S.exam, remoto);
    try { S.exam = newer(S.exam, JSON.parse(almacenamiento.getItem(KEYG+'exam') || 'null')); } catch(e){}
    if (S.exam) examPut();`,
  );
  cambiar(
    "if ('soc' in d) S.soc = normSoc(d.soc);",
    "if ('soc' in d) socGlobalRemoto(d.soc);",
  );
  cambiar(
    'else S.soc.comp.find(c => c.a === a).src = src;',
    "else { const previo = S.soc.comp.find(c => c.a === a); if (src !== 'cod' || previo.src === 'cod') previo.src = src; }",
  );
  cambiar(
    'const o = S.opts, ui = S.ui; S = DEF(); applyArc(); S.opts = o; S.ui = ui;',
    `const o = S.opts, ui = S.ui; S = DEF(); applyArc(); S.opts = o; S.ui = ui;
    try { S.exam = JSON.parse(almacenamiento.getItem(KEYG+'exam') || 'null'); socGlobalGet(); } catch(e){}`,
  );
  const ini = s.indexOf('function socGlobalPut() {');
  const fin = s.indexOf('/* ---- Paquetes de preguntas ---- */', ini);
  if (ini < 0 || fin < 0)
    throw new Error('Faltan las preferencias compartidas R12');
  s =
    s.slice(0, ini) +
    `
let socCompartidoVisto = '';
let socCompartidoInicial;
const formaCompartida = s => J({alias:s.alias,comp:s.comp.filter(c=>c.src !== 'cod')});
function socGlobalPut(forzar = false) {
  try {
    const anterior = JSON.parse(almacenamiento.getItem(KEYG+'soc') || 'null');
    const comp = S.soc.comp.filter(c=>c.src !== 'cod');
    const forma = formaCompartida(S.soc);
    if (!forzar && forma === socCompartidoVisto) return;
    socCompartidoVisto = forma;
    // soc.at también cambia al publicar o completar retos. La fecha de los
    // campos compartidos vive solo en el borrador local, fuera del JSON remoto.
    if (!forzar || !Number.isSafeInteger(S.socGlobalAt)) S.socGlobalAt = S.soc.at || Date.now();
    if (anterior && anterior.alias === S.soc.alias && J(anterior.comp) === J(comp)) {
      S.socGlobalAt = anterior.at;
      return;
    }
    almacenamiento.setItem(KEYG+'soc', J({alias:S.soc.alias,comp,at:S.socGlobalAt}));
  } catch(e){}
}
function socGlobalGet() {
  let g; try { g = JSON.parse(almacenamiento.getItem(KEYG+'soc') || 'null'); } catch(e){}
  if (!Number.isSafeInteger(S.socGlobalAt)) S.socGlobalAt = S.soc.at || 0;
  if (!socCompartidoInicial) socCompartidoInicial = {forma:formaCompartida(S.soc), docAt:S.soc.at, at:S.socGlobalAt};
  if (!g || S.socGlobalAt > (+g.at || 0)) {
    if (S.soc.alias || S.soc.comp.some(c=>c.src !== 'cod') || S.socGlobalAt) socGlobalPut(true);
    else socCompartidoVisto = J({alias:'',comp:[]});
    return false;
  }
  const n = normSoc(g), alias = S.soc.alias;
  const comp = n.comp.filter(c=>c.src !== 'cod').concat(S.soc.comp.filter(c=>c.src === 'cod' && !n.comp.some(x=>x.a===c.a)));
  const cambio = alias !== n.alias || J(S.soc.comp) !== J(comp);
  S.soc.alias = n.alias; S.soc.comp = comp;
  S.socGlobalAt = n.at;
  socCompartidoVisto = J({alias:n.alias,comp:n.comp.filter(c=>c.src !== 'cod')});
  if (alias !== n.alias) S.soc.pub = false;
  S.soc.at = Math.max(S.soc.at,n.at);
  return cambio;
}
function socGlobalRemoto(valor) {
  const anterior = S.soc, nuevo = normSoc(valor), forma = formaCompartida(nuevo);
  // Si el servidor devuelve la copia que ya conocíamos al entrar, conservar
  // su fecha compartida, no la fecha más reciente de una publicación local.
  if (forma !== formaCompartida(anterior)) {
    S.socGlobalAt = socCompartidoInicial?.forma === forma && nuevo.at <= socCompartidoInicial.docAt
      ? socCompartidoInicial.at : nuevo.at;
  }
  S.soc = nuevo; socGlobalGet();
}

` +
    s.slice(fin);
  return s;
}
