// Estos recursos son documentos propios del campus servidos bajo el mismo origen.
(() => {
  if (window.parent === window) return;
  let parentRoot;
  try {
    if (window.parent.location.origin !== location.origin) return;
    parentRoot = window.parent.document.documentElement;
  } catch {
    return;
  }
  const root = document.documentElement;
  const colors = {
    fondo: '--surface-ground',
    panel: '--surface-card',
    suave: '--surface-hover',
    panelTexto: '--campus-card-text',
    panelSecundario: '--campus-card-muted',
    panelBorde: '--campus-card-border',
    panelAcento: '--campus-card-accent',
    borde: '--surface-border',
    texto: '--text-color',
    secundario: '--text-color-secondary',
    acento: '--campus-accent',
    marca: '--primary-color',
    contraste: '--primary-color-text',
  };
  function sync() {
    const theme = parentRoot.dataset.campusTheme;
    root.dataset.campusTheme = theme === 'dark' ? 'dark' : 'light';
    const style = window.parent.getComputedStyle(parentRoot);
    for (const [key, token] of Object.entries(colors)) {
      root.style.setProperty('--embed-' + key, style.getPropertyValue(token));
    }
    const host = document.querySelector('[data-tkf-simulador]');
    if (host) host.dataset.campusTheme = root.dataset.campusTheme;
  }
  const observer = new MutationObserver(sync);
  function listen() {
    sync();
    observer.observe(parentRoot, { attributes: true, attributeFilter: ['style', 'data-campus-theme'] });
  }
  listen();
  window.addEventListener('pageshow', listen);
  window.addEventListener('pagehide', () => observer.disconnect());
})();
