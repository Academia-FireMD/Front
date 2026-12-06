import { FUENTE_PLATAFORMA } from '../cursos/ui/hidraulica-presentacion.util';
import { adaptarPsico } from '../psicotecnicos/psico-adaptador';
import { ConfigFrame } from './estudio-frame-runtime';
import bridge from './estudio-bridge.frame';
import { reglasTemaEstudio } from './estudio-tema';
import { PSICO_PRESENTACION } from './estudio-presentacion';

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'";

export function prepararDocumentoEstudio(
  html: string,
  config: ConfigFrame,
  imagenes: Record<string, string>,
): string {
  const documento = adaptarPsico(html);
  if (!/<head\s*>/i.test(documento) || !/<\/head\s*>/i.test(documento))
    throw new Error('El visor no recibió un documento completo');
  const params = JSON.stringify(config).replaceAll('<', '\\u003c');
  const imagenesJson = JSON.stringify(imagenes).replaceAll('<', '\\u003c');
  const css = `
    :root { --hd: ${FUENTE_PLATAFORMA}; --bd: ${FUENTE_PLATAFORMA}; }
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
      ${PSICO_PRESENTACION}
    }
  `;
  return documento
    .replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi, '')
    .replace(
      /<head\s*>/i,
      () =>
        `<head><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer"><style id="estudio-campus-tema" media="screen">:root {}</style><script>${bridge}\nwindow.TF_ESTUDIO=iniciarPuenteEstudio(${params});window.TF_PERFILES_IMAGENES=${imagenesJson};</script>`,
    )
    .replace(/<\/head\s*>/i, () => `<style>${css}</style></head>`);
}
