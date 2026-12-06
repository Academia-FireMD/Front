import { CampusChartThemeService } from '../campus-chart-theme.service';
import { Component, Input, computed, inject, input } from '@angular/core';

@Component({
  selector: 'app-pie-chart',
  templateUrl: './pie-chart.component.html',
  styleUrl: './pie-chart.component.scss',
})
export class PieChartComponent {
  private readonly theme = inject(CampusChartThemeService);
  readonly options = input({
    cutout: '60%',
    plugins: {},
  });
  readonly displayOptions = computed(() => {
    const palette = this.theme.palette();
    const options = this.options();
    return palette ? { ...options, color: palette.text } : options;
  });
  @Input() public data = {
    labels: [] as Array<any>,
    datasets: [] as Array<any>,
  };
}
