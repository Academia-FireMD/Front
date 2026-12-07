import { AppearancePreference } from '../shared/models/appearance.model';
import { Oposicion } from '../shared/models/subscription.model';
import { GRUPO_COMUNIDAD_VALENCIANA, oposiciones } from '../utils/consts';
import { AparienciaEstudio } from './estudio-frame-runtime';

/** Reglas ya compiladas del tema activo, sin recursos externos para el iframe. */
export function reglasTemaEstudio(): string {
  const reglas: string[] = [];
  const recoger = (lista: CSSRuleList) => {
    for (const regla of Array.from(lista)) {
      if (regla instanceof CSSStyleRule) {
        if (
          !/\.p-(button|inputtext|card|tabmenu|accordion)(?:[\s.:#\[>,+~]|$)/.test(
            regla.selectorText,
          )
        )
          continue;
        if (!/url\s*\(|<\/style/i.test(regla.cssText))
          reglas.push(regla.cssText);
      } else if (
        'cssRules' in regla &&
        !(regla instanceof CSSMediaRule) &&
        !(regla instanceof CSSSupportsRule)
      ) {
        recoger((regla as CSSGroupingRule).cssRules);
      }
    }
  };
  for (const hoja of Array.from(document.styleSheets)) {
    try {
      recoger(hoja.cssRules);
    } catch {
      /* Las hojas de otro origen no son necesarias. */
    }
  }
  return reglas.join('\n');
}

export function aparienciaEstudio(
  preferencia?: AppearancePreference,
): AparienciaEstudio {
  const raiz = document.documentElement;
  const estilos = getComputedStyle(raiz);
  const tema = raiz.dataset['campusTheme'] === 'dark' ? 'dark' : 'light';
  const oscuro = tema === 'dark';
  const color = (token: string, fallback: string) => {
    const valor = estilos.getPropertyValue(token).trim();
    return CSS.supports('color', valor) ? valor : fallback;
  };
  return {
    tema,
    preferencia,
    colores: {
      '--primary-color': color('--primary-color', '#bb292a'),
      '--secondary-color': color('--secondary-color', '#a72122'),
      '--primary-color-text': color('--primary-color-text', '#fff'),
      '--secondary-color-text': color('--secondary-color-text', '#fff'),
      '--primary-color-darker': color('--primary-color-darker', '#a72122'),
      '--campus-primary-active-text': color(
        '--campus-primary-active-text',
        '#fff',
      ),
      '--campus-acento': color(
        '--campus-accent',
        oscuro
          ? 'color-mix(in srgb, var(--primary-color) 48%, var(--campus-texto))'
          : 'var(--primary-color)',
      ),
      '--campus-tarjeta-texto': color(
        '--campus-card-text',
        oscuro ? '#f1f5f9' : '#2c2c2c',
      ),
      '--campus-tarjeta-secundario': color(
        '--campus-card-muted',
        oscuro ? '#c1ccda' : '#555f6e',
      ),
      '--campus-tarjeta-acento': color(
        '--campus-card-accent',
        oscuro ? '#f1f5f9' : '#2c2c2c',
      ),
      '--campus-tarjeta-borde': color(
        '--campus-card-border',
        oscuro ? '#778290' : '#868e96',
      ),
      '--campus-fondo': color(
        '--surface-ground',
        oscuro ? '#14171d' : '#f4f6f8',
      ),
      '--campus-superficie': color(
        '--surface-card',
        oscuro ? '#1c2028' : '#fff',
      ),
      '--campus-suave': color('--surface-100', oscuro ? '#252a34' : '#f4f6f8'),
      '--campus-texto': color('--text-color', oscuro ? '#f0f2f5' : '#1f2429'),
      '--campus-secundario': color(
        '--text-color-secondary',
        oscuro ? '#b1bac8' : '#6b7280',
      ),
      '--campus-borde': color(
        '--surface-border',
        oscuro ? '#3d4553' : '#d9dde2',
      ),
    },
  };
}

let imagenes: Promise<Record<'cv' | 'cam', string>> | undefined;
export function imagenesPerfilEstudio(): Promise<Record<'cv' | 'cam', string>> {
  return (imagenes ??= (async () => {
    async function png(ruta: string | null): Promise<string> {
      if (!ruta) return '';
      try {
        const respuesta = await fetch(new URL(ruta, document.baseURI), {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(4000),
        });
        if (!respuesta.ok) return '';
        const bytes = new Uint8Array(await respuesta.arrayBuffer());
        if (
          bytes.length > 1024 * 1024 ||
          ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)
        )
          return '';
        const blob = new Blob([bytes], { type: 'image/png' });
        return await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blob);
        });
      } catch {
        return '';
      }
    }
    const [cv, cam] = await Promise.all([
      png(GRUPO_COMUNIDAD_VALENCIANA.image),
      png(oposiciones[Oposicion.MADRID].image),
    ]);
    return { cv, cam };
  })());
}

/** Copia raster del logo configurado, cuando el CDN permite su lectura.
 * El motor aislado solo recibe PNG saneado; nunca una URL o SVG externo.
 * En modo offline o ante un logo inválido permanece el logo del original.
 */
export async function logoR12Estudio(
  ruta: string | null,
): Promise<string | undefined> {
  if (!ruta) return undefined;
  try {
    const url = new URL(ruta, document.baseURI);
    if (!['http:', 'https:'].includes(url.protocol)) return undefined;
    const respuesta = await fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    });
    if (!respuesta.ok) return undefined;
    const blob = await respuesta.blob();
    if (
      blob.size > 2 * 1024 * 1024 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)
    )
      return undefined;
    const imagen = await createImageBitmap(blob);
    try {
      if (
        imagen.width < 1 ||
        imagen.height < 1 ||
        imagen.width > 4096 ||
        imagen.height > 4096
      )
        return undefined;
      const lienzo = document.createElement('canvas');
      const escala = Math.min(1, 288 / imagen.width, 96 / imagen.height);
      lienzo.width = Math.max(1, Math.round(imagen.width * escala));
      lienzo.height = Math.max(1, Math.round(imagen.height * escala));
      const ctx = lienzo.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
      return lienzo.toDataURL('image/png');
    } finally {
      imagen.close();
    }
  } catch {
    return undefined;
  }
}
