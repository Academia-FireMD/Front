import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';

function leerPaleta() {
  const root = document.documentElement;
  if (root.dataset['campusTheme'] !== 'dark') return null;
  const css = getComputedStyle(root);
  return {
    text: css.getPropertyValue('--campus-card-text').trim(),
    edge: css.getPropertyValue('--campus-card-border').trim(),
    surface: css.getPropertyValue('--surface-card').trim(),
  };
}

@Injectable({ providedIn: 'root' })
export class CampusChartThemeService {
  // Canvas no hereda variables CSS. Releer también al editar la marca sin cambiar el modo.
  readonly palette = signal(leerPaleta(), {
    equal: (a, b) =>
      a?.text === b?.text && a?.edge === b?.edge && a?.surface === b?.surface,
  });
  readonly echarts = computed(() => {
    const p = this.palette();
    if (!p) return null;
    const axis = {
      axisLabel: { color: p.text },
      axisLine: { lineStyle: { color: p.edge } },
      splitLine: { lineStyle: { color: p.edge } },
      nameTextStyle: { color: p.text },
    };
    return {
      backgroundColor: 'transparent',
      textStyle: { color: p.text },
      legend: { textStyle: { color: p.text } },
      tooltip: {
        backgroundColor: p.surface,
        textStyle: { color: p.text },
        borderColor: p.edge,
      },
      categoryAxis: axis,
      valueAxis: axis,
    };
  });

  constructor() {
    const observer = new MutationObserver(() => this.palette.set(leerPaleta()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-campus-theme'],
    });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}
