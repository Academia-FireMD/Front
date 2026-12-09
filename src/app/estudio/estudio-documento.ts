import { FUENTE_PLATAFORMA } from '../cursos/ui/hidraulica-presentacion.util';
import { adaptarPsico } from '../psicotecnicos/psico-adaptador';
import { adaptarLibrillo } from '../documentacion/librillo-adaptador';
import { sustituir } from './estudio-documento.util';
import { RecursoEstudio } from './estudio-api.service';
import { ConfigFrame } from './estudio-frame-runtime';
import bridge from './estudio-bridge.frame';
import fuentesR12 from './fuentes-r12/fuentes.frame';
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
    // El servidor también declara una CSP. Permitir únicamente las fuentes
    // incrustadas, conservando ambas políticas y el sandbox opaco.
    documento = documento
      .replace('font-src https://fonts.gstatic.com;', 'font-src data:;')
      .replace(
        "style-src 'unsafe-inline' https://fonts.googleapis.com;",
        "style-src 'unsafe-inline';",
      );
    if (
      config.logoR12 &&
      /^data:image\/png;base64,[0-9A-Za-z+/=]+$/.test(config.logoR12)
    ) {
      documento = documento.replace(
        /<img class="logo"[^>]*>/,
        () =>
          `<img class="logo" data-campus-marca src="${config.logoR12}" alt="Logo de la academia">`,
      );
    }
    if (config.previaPublicada) {
      documento = sustituir(
        documento,
        '<header class="bar">',
        '<header class="bar" aria-label="Vista previa de solo lectura; no guarda progreso">',
      );
      documento = sustituir(
        documento,
        "$('#docDemo').hidden = !DOC.demo;",
        "$('#docDemo').hidden = false; $('#docDemo').textContent = 'Solo lectura'; $('#docDemo').title = 'Vista previa: no guarda progreso';",
      );
    }
    if (
      config.pdfOriginal &&
      config.formato !== 'pdf' &&
      !config.accionesExtra?.includes('pdf')
    ) {
      documento = sustituir(
        documento,
        '<div class="doc">',
        '<button class="barbtn home r12-pdf" id="pdfOriginalBtn" aria-label="Abrir PDF original" title="Abrir PDF original" type="button"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5h6l4 4v9H3zM9 1.5v4h4M5 9h6M5 11.5h6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg></button><div class="doc">',
      );
    }
    if (config.accionesExtra?.length) {
      const etiquetas = {
        pdf: 'Abrir PDF original',
        r12: 'Edición interactiva',
        edicion: 'Edición interactiva',
        editor: 'Editar referencias',
        'banco-test': 'Hacer test del banco',
        'banco-tarjetas': 'Tarjetas del banco',
      };
      const opcion = (accion: keyof typeof etiquetas) =>
        `<button type="button" data-accion="${accion}">${etiquetas[accion]}</button>`;
      const normales = config.accionesExtra.filter(
        (a) => !a.startsWith('banco-'),
      );
      const banco = config.accionesExtra.filter((a) => a.startsWith('banco-'));
      documento = sustituir(
        documento,
        '<div class="doc">',
        '<details class="r12-extra" id="campusExtra"><summary class="barbtn" aria-label="Más opciones del documento" title="Más opciones del documento"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><circle cx="3" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="13" cy="8" r="1.5"/></svg></summary><div class="r12-extra-panel">' +
          normales.map(opcion).join('') +
          (banco.length
            ? '<div class="r12-extra-titulo">Banco del tema</div>' +
              banco.map(opcion).join('')
            : '') +
          '</div></details><div class="doc">',
      );
    }
    documento = sustituir(
      documento,
      "$('#docTit').textContent = DOC.titulo;",
      "$('#docTit').textContent = DOC.titulo; $('#docTit').title = DOC.titulo;",
    );
    documento = sustituir(
      documento,
      '<button class="sync" id="sync" data-act="syncNow" hidden></button>',
      '<button class="sync" id="sync" data-act="syncNow" hidden></button><span class="r12-sync-live" id="syncLive" role="status"></span>',
    );
    documento = sustituir(
      documento,
      "if (U.ov === 'prog') renderOv();\n}\nfunction syncHTML()",
      "const mensaje = SYT[st][1] + (SY.big ? '. Algunos cambios solo se guardan en este dispositivo.' : ''); $('#syncLive').textContent = mensaje; $('.bar [data-act=prog]').setAttribute('aria-describedby', 'syncLive');\n  if (U.ov === 'prog') renderOv();\n}\nfunction syncHTML()",
    );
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
    // El lector conserva sus controles originales; la preferencia pertenece
    // al campus, nunca al borrador del documento (tampoco en la vista editorial).
    documento = sustituir(
      documento,
      "  const t = S.opts.theme;\n  if (t === 'light' || t === 'dark') return t;\n  if (THEME0 === 'light' || THEME0 === 'dark') return THEME0;\n  return DARKMQ && DARKMQ.matches ? 'dark' : 'light';",
      "  return document.documentElement.dataset.campusTheme === 'dark' ? 'dark' : 'light';",
    );
    documento = sustituir(
      documento,
      "  const t = S.opts.theme, r = document.documentElement;\n  if (t === 'auto') { if (THEME0) r.setAttribute('data-theme', THEME0); else r.removeAttribute('data-theme'); }\n  else r.setAttribute('data-theme', t);\n  themeBtn();",
      "  document.documentElement.setAttribute('data-theme', curTheme()); themeBtn();",
    );
    documento = sustituir(
      documento,
      "function setTheme(t) {\n  S.opts.theme = t === 'light' || t === 'dark' ? t : 'auto';\n  try { almacenamiento.setItem(THEMEK, S.opts.theme); } catch (e) {}\n  applyTheme(); save(); themePaint();\n}",
      "new MutationObserver(() => { const antes = document.documentElement.dataset.theme; applyTheme(); if (antes !== curTheme()) themePaint(); if (U.ov === 'prog') renderOv(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-campus-theme','data-campus-preference'] });\nfunction setTheme(t) { window.TF_ESTUDIO.aparienciaR12(t === 'auto' ? 'system' : t); }",
    );
    documento = sustituir(
      documento,
      'n = nota(st.a, st.e, st.n), o = S.opts;',
      "n = nota(st.a, st.e, st.n), o = {...S.opts, theme: document.documentElement.dataset.campusPreference === 'system' ? 'auto' : document.documentElement.dataset.campusPreference};",
    );
    documento = sustituir(
      documento,
      "const hb = $('#homeBtn'), lg = $('.bar .logo');",
      "const hb = $('#homeBtn'), lg = $('.bar .logo'); const pdf = $('#pdfOriginalBtn'); if (pdf) pdf.addEventListener('click', () => window.TF_ESTUDIO.navegacionR12('pdf')); const extra = $('#campusExtra'); if (extra) { extra.addEventListener('click', e => { const b = e.target.closest('[data-accion]'); if (b) { extra.open=false; window.TF_ESTUDIO.navegacionExtraR12(b.dataset.accion); } }); extra.addEventListener('keydown', e => { if(e.key==='Escape' && extra.open){ e.stopPropagation(); extra.open=false; extra.querySelector('summary').focus(); } }); document.addEventListener('pointerdown', e => { if(extra.open && !extra.contains(e.target)) extra.open=false; }); }",
    );
    // El motor ya guarda y sincroniza en goHome: se conserva esa salida,
    // pero el logo es ahora el único control visible de retorno.
    documento = sustituir(
      documento,
      "if (hb) { hb.hidden = false; hb.addEventListener('click', goHome); }",
      'if (hb) hb.remove();',
    );
    documento = sustituir(
      documento,
      "if (lg) { lg.style.cursor = 'pointer'; lg.title = 'Volver al temario'; lg.addEventListener('click', goHome); }",
      "if (lg) { const boton = document.createElement('button'); boton.type = 'button'; boton.className = 'r12-logo-salida'; boton.setAttribute('aria-label', 'Técnika Fire — Volver al campus'); boton.title = 'Volver al campus'; lg.before(boton); boton.append(lg); boton.addEventListener('click', goHome); }",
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
    ${esR12 ? fuentesR12 : ''}
    ${esR12 ? '' : `:root { --hd: ${FUENTE_PLATAFORMA}; --bd: ${FUENTE_PLATAFORMA}; --f-display: ${FUENTE_PLATAFORMA}; --f-body: ${FUENTE_PLATAFORMA}; }`}
    @media screen {
      :root {
        --campus-accion: var(--primary-color);
      }
      :root[data-campus-theme="dark"] {
        color-scheme: dark;
      }
      ${
        esR12
          ? ''
          : `
        :focus-visible { outline: 2px solid var(--campus-acento); outline-offset: 2px; }
        @media (max-width: 560px) { .alias { display: flex; flex-wrap: wrap; } .alias input { min-width: 0; max-width: 100%; } }
        ${reglasTemaEstudio()}
      `
      }
      ${
        esR12
          ? `
        .r12-sync-live { position:absolute; width:1px; height:1px; clip-path:inset(50%); overflow:hidden; white-space:nowrap; }
        .barbtn.r12-pdf { padding:7px 8px; }
        .r12-extra { position:relative; flex:none; z-index:50; }
        .r12-extra > summary { display:grid; place-items:center; width:34px; height:34px; padding:0; cursor:pointer; list-style:none; }
        .r12-extra > summary::-webkit-details-marker { display:none; }
        .r12-extra > summary:focus-visible { outline:2px solid var(--bar-ink); outline-offset:2px; }
        .r12-extra-panel { position:absolute; top:calc(100% + 6px); left:0; min-width:205px; display:grid; gap:2px; padding:5px; border:1px solid var(--line); border-radius:6px; box-shadow:0 6px 20px #0004; color:var(--ink); background:var(--panel); }
        .r12-extra-panel button { text-align:start; min-height:44px; padding:8px 10px; border-radius:4px; color:var(--ink); font-family:var(--f-body); font-size:14px; }
        .r12-extra-panel button:hover,.r12-extra-panel button:focus-visible { background:var(--brand-soft); outline:1px solid var(--brand); }
        .r12-extra-titulo { font:600 12px var(--f-body); padding:8px 10px 2px; color:var(--muted, var(--ink)); }
        @media (min-width:1100px) { .r12-extra {margin-inline:-7px;} }
        @media (min-width:1100px) {
          .barbtn.r12-pdf { margin-inline:-7px; }
        }
        @media (min-width:1360px) and (max-width:1599px) {
          .bar:has(.r12-pdf,.r12-extra):is(.sy-ok,.sy-pend,.sy-sync) .sync { display:none; }
          .bar:has(.r12-pdf,.r12-extra):is(.sy-ok,.sy-pend,.sy-sync) .barbtn[data-act="prog"]::after { display:block; }
        }
        .bar .r12-logo-salida { display:flex; align-items:center; flex:none; min-height:44px; border:0; padding:0; background:transparent; cursor:pointer; }
        .bar .r12-logo-salida:focus-visible { outline:2px solid var(--bar-ink); outline-offset:2px; border-radius:4px; }
        .bar .logo[data-campus-marca] { max-width:110px; object-fit:contain; }
        :root[data-campus-r12-marca="personalizada"] {
          --brand:var(--primary-color); --brand-ink:var(--primary-color-text);
          --brand-soft:color-mix(in srgb,var(--brand) 13%,var(--card));
        }
        :root[data-campus-r12-marca="personalizada"] .barbtn.hot {
          background:var(--brand); border-color:var(--brand); color:var(--brand-ink);
        }
        :root[data-theme="dark"][data-campus-r12-fondo="personalizado"] { --bg:var(--campus-fondo); }
        :root[data-theme="dark"][data-campus-r12-superficie="personalizada"] { --panel:var(--campus-superficie); --card:var(--campus-superficie); --paper:var(--campus-superficie); }
      `
          : ''
      }
      ${recurso.tipo === 'psico' ? PSICO_PRESENTACION : esR12 ? '' : LIBRILLO_PRESENTACION}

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
        `<head><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer"><style id="estudio-campus-tema" media="screen">:root {}</style><script>${bridge}\n${esR12 ? librilloR12 : ''}\nwindow.TF_ESTUDIO=iniciarPuenteEstudio(${params});${esR12 ? "window.TF_HOME=()=>window.TF_ESTUDIO.navegacionR12('volver');" : ''}${esR12 ? (config.preview ? 'window.TF_LIBRILLO={retos:false,almacen:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}};' : 'window.TF_LIBRILLO=conectarLibrilloR12(window.TF_ESTUDIO);') : ''}${esR12 && config.capacidades?.retos === false ? 'window.TF_LIBRILLO.retos=false;' : ''}window.TF_PERFILES_IMAGENES=${imagenesJson};</script>`,
    )
    .replace(/<\/head\s*>/i, () => `<style>${css}</style></head>`);
}
