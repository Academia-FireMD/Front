import { FUENTE_PLATAFORMA } from '../cursos/ui/hidraulica-presentacion.util';
import { adaptarPsico } from '../psicotecnicos/psico-adaptador';
import { adaptarLibrillo } from '../documentacion/librillo-adaptador';
import { sustituir } from './estudio-documento.util';
import { RecursoEstudio } from './estudio-api.service';
import { ConfigFrame } from './estudio-frame-runtime';
import bridge from './estudio-bridge.frame';
import librilloR12 from '../documentacion/librillo-r12.frame';
import { adaptarCapacidadesR12 } from './estudio-capacidades-r12';
import { reglasTemaEstudio } from './estudio-tema';
import {
  LIBRILLO_PRESENTACION,
  PSICO_PRESENTACION,
} from './estudio-presentacion';

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'";

export function prepararDocumentoEstudio(
  html: string,
  recurso: RecursoEstudio,
  config: ConfigFrame,
  imagenes: Record<string, string> = {},
): string {
  const esR12 = recurso.tipo === 'librillo' && config.edition === 'R12';
  let documento = esR12
    ? html
    : recurso.tipo === 'psico'
      ? adaptarPsico(html)
      : adaptarLibrillo(html);
  if (esR12) {
    // El menú del campus ocupa parte del ancho: conservar las tres columnas
    // en la tableta horizontal sin ocultar la navegación del campus.
    documento = documento
      .replaceAll('1099px', '999px')
      .replaceAll('1100px', '1000px');
    if (!documento.includes('<!--TF_LIBRILLO_CONFIG:'))
      throw new Error('Falta el marcador del Librillo R12');
    if (
      config.pagina !== undefined &&
      Number.isSafeInteger(config.pagina) &&
      config.pagina > 0
    ) {
      documento = sustituir(
        documento,
        '\nbuildSides();\nbuildSheets();',
        `\nS.hoja = Math.min(DOC.hojas.length - 1, ${config.pagina - 1});\nbuildSides();\nbuildSheets();`,
      );
    }
    const inicio = documento.indexOf('const IMG = {}; let imgDB = null;');
    const fin = documento.indexOf('async function imgShrink(file)', inicio);
    if (inicio < 0 || fin < 0)
      throw new Error('Falta el almacén de imágenes R12');
    documento =
      documento.slice(0, inicio) +
      `
const IMG = {};
const imgKey = id => KEY + ':imagen:' + id;
window.TF_ESTUDIO.rawKeys().filter(k => k.startsWith(KEY + ':imagen:')).forEach(k => { IMG[k.slice((KEY + ':imagen:').length)] = almacenamiento.getItem(k); });
const IMGREADY = Promise.resolve();
function imgStore(id, d) { IMG[id] = d; almacenamiento.setItem(imgKey(id), d); }
function imgDrop(id) { delete IMG[id]; almacenamiento.removeItem(imgKey(id)); }
` +
      documento.slice(fin);
    const estado = 'if (SY.st === st) return; SY.st = st;';
    if (!documento.includes(estado))
      throw new Error('Falta el estado de sincronización R12');
    documento = documento.replace(
      estado,
      `${estado} window.TF_ESTUDIO.status(({local:'ready',ok:SY.big?'limited':'saved',pend:'pending',sync:'saving',off:'offline',auth:'error'})[st] || 'error'); void window.TF_ESTUDIO.writeRaw('pendiente', st === 'ok' && !SY.big ? '0' : '1').catch(()=>window.TF_ESTUDIO.status('limited'));`,
    );
    // Las partes grandes permanecen en el dispositivo y se reintentan cuando
    // cambian, sin bloquear las demás ni marcar el perfil como sincronizado.
    documento = sustituir(
      documento,
      "['at', 'bj', 'hb'].forEach",
      "['at', 'bj', 'hb', 'big'].forEach",
    );
    documento = sustituir(
      documento,
      'const syncPending = ',
      'const enviable = n => partDirty(n) && obj(SY.meta.big)[n] !== hsh(partGet(n));\nconst syncPending = ',
    );
    documento = sustituir(
      documento,
      'SY.meta.dirty.length > 0',
      'SY.meta.dirty.some(n => parteDelDocumento(n) && enviable(n))',
    );
    documento = sustituir(
      documento,
      'MAINP.some(partDirty)',
      'MAINP.some(enviable)',
    );
    documento = sustituir(
      documento,
      'MAINP.forEach(n => { if (partDirty(n)) add(n); });',
      'MAINP.forEach(n => { if (enviable(n)) add(n); });',
    );
    documento = sustituir(
      documento,
      'if (parteDelDocumento(n)) add(n); else undirty(n);',
      'if (!parteDelDocumento(n)) undirty(n); else if (enviable(n)) add(n);',
    );
    documento = sustituir(
      documento,
      'let conflict = false; SY.big = false;',
      'let conflict = false;',
    );
    documento = sustituir(
      documento,
      'if (r.ok) {\n      if (out[n].j',
      'if (r.ok) {\n      delete M.big[n];\n      if (out[n].j',
    );
    documento = sustituir(
      documento,
      'SY.big = true; undirty(n);',
      'M.big[n] = hsh(sent[n]);',
    );
    documento = sustituir(
      documento,
      'saveMeta(); SY.busy = false;',
      'SY.big = Object.keys(obj(SY.meta.big)).some(n => parteDelDocumento(n) && partDirty(n) && SY.meta.big[n] === hsh(partGet(n)));\n  saveMeta(); SY.busy = false;',
    );
    const paquete = 'const p = await SOCAD.get(a); if (p) pkSave(p); return p;';
    if (!documento.includes(paquete))
      throw new Error('Falta el lector de retos R12');
    documento = documento.replace(
      paquete,
      'const recibido = await SOCAD.get(a); const p = recibido ? normPack(recibido, a) : null; if (p) pkSave(p); return p;',
    );
    // El motor debe seguir el tema resuelto del campus, también en la previa.
    documento = sustituir(
      documento,
      "  const t = S.opts.theme;\n  if (t === 'light' || t === 'dark') return t;\n  if (THEME0 === 'light' || THEME0 === 'dark') return THEME0;\n  return DARKMQ && DARKMQ.matches ? 'dark' : 'light';",
      "  return document.documentElement.dataset.campusTheme === 'dark' ? 'dark' : 'light';",
    );
    documento = sustituir(
      documento,
      "  const t = S.opts.theme, r = document.documentElement;\n  if (t === 'auto') { if (THEME0) r.setAttribute('data-theme', THEME0); else r.removeAttribute('data-theme'); }\n  else r.setAttribute('data-theme', t);\n  themeBtn();",
      "  document.documentElement.setAttribute('data-theme', curTheme());",
    );
    documento = sustituir(
      documento,
      'function setTheme(t) {',
      "new MutationObserver(() => { applyTheme(); themePaint(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-campus-theme'] });\nfunction setTheme(t) {",
    );
    documento = documento.replace(/<img class="logo"[^>]*>/, '');
    documento = documento.replace(
      /<button class="barbtn thm" id="thmBtn"[^>]*><\/button>/,
      '',
    );
    documento = documento.replace(
      /^\s*<div><span class="lbl">Aspecto<\/span>.*<\/div>\s*$/m,
      '',
    );
    const arranque = 'syncStart();';
    if (!documento.includes(arranque))
      throw new Error('Falta el arranque de sincronización R12');
    documento = documento.replace(
      arranque,
      `window.TF_ESTUDIO.configure({retry:()=>syncRun(true),flush:()=>{flushNote();flushInk();saveNow();saveMeta();return syncRun(false)}}); ${arranque}`,
    );
  }
  if (esR12 && !config.preview) documento = adaptarCapacidadesR12(documento);
  if (!/<head\s*>/i.test(documento) || !/<\/head\s*>/i.test(documento))
    throw new Error('El visor no recibió un documento completo');
  const params = JSON.stringify(config).replaceAll('<', '\\u003c');
  const imagenesJson = JSON.stringify(imagenes).replaceAll('<', '\\u003c');
  const css = `
    ${esR12 ? '' : `:root { --hd: ${FUENTE_PLATAFORMA}; --bd: ${FUENTE_PLATAFORMA}; --f-display: ${FUENTE_PLATAFORMA}; --f-body: ${FUENTE_PLATAFORMA}; }`}
    @media screen {
      :root {
        --campus-accion: var(--primary-color);
      }
      :root[data-campus-theme="dark"] {
        color-scheme: dark;
      }
      :focus-visible { outline: 2px solid var(--campus-acento); outline-offset: 2px; }
      @media (max-width: 560px) { .alias { display: flex; flex-wrap: wrap; } .alias input { min-width: 0; max-width: 100%; } }
      ${reglasTemaEstudio()}
      ${esR12 ? '.bar #sync { display:none; }' : ''}
      ${recurso.tipo === 'psico' ? PSICO_PRESENTACION : esR12 ? '' : LIBRILLO_PRESENTACION}
      ${esR12 && !config.preview ? '.bar .doc { padding-left: 52px !important; }' : ''}
      ${esR12 ? '.bar .doc { border:0; padding:0; } .bar .doc .l2 { display:flex; } .bar .step button, .bar .step select, .bar .barbtn { min-height:44px; } @media (max-width:560px) { .bar .doc { display:flex; flex:1 0 100%; } .bar .doc .l2 { display:flex; } .bar > .barbtn:not(.home) { flex:1 1 auto; min-width:max-content; } }' : ''}
      ${esR12 ? '@media (min-width:1000px) and (max-width:1099px) { .cols { --L:clamp(230px,23vw,270px); --R:clamp(230px,23vw,270px); } }' : ''}
    }
  `;
  return (
    recurso.tipo === 'librillo'
      ? documento.replace(
          /<html\b([^>]*)>/i,
          (_, atributos: string) =>
            '<html data-theme="light"' +
            atributos.replace(
              /\sdata-theme\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
              '',
            ) +
            '>',
        )
      : documento
  )
    .replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi, '')
    .replace(
      /<head\s*>/i,
      () =>
        `<head><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer"><style id="estudio-campus-tema" media="screen">:root {}</style><script>${bridge}\n${esR12 ? librilloR12 : ''}\nwindow.TF_ESTUDIO=iniciarPuenteEstudio(${params});${esR12 ? (config.preview ? 'window.TF_LIBRILLO={retos:false,almacen:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}};' : 'window.TF_LIBRILLO=conectarLibrilloR12(window.TF_ESTUDIO);') : ''}window.TF_PERFILES_IMAGENES=${imagenesJson};</script>`,
    )
    .replace(/<\/head\s*>/i, () => `<style>${css}</style></head>`);
}
