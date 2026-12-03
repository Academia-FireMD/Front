import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { AppearanceService } from '../../../services/appearance.service';

@Component({
  selector: 'app-appearance-toggle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './appearance-toggle.component.html',
  styleUrl: './appearance-toggle.component.scss',
})
export class AppearanceToggleComponent {
  readonly appearance = inject(AppearanceService);
  readonly label = computed(() =>
    this.appearance.theme() === 'dark'
      ? 'Activar modo claro'
      : 'Activar modo oscuro',
  );
}
