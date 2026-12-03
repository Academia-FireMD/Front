import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppearanceToggleComponent } from './appearance-toggle.component';

@Component({
  selector: 'app-public-appearance-layout',
  standalone: true,
  imports: [RouterOutlet, AppearanceToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="public-header"><app-appearance-toggle /></header>
    <div class="public-content"><router-outlet /></div>
  `,
  styles: `
    :host {
      display: flex;
      min-height: 100%;
      flex-direction: column;
    }

    .public-header {
      display: flex;
      justify-content: flex-end;
      padding-inline: max(0.75rem, env(safe-area-inset-right));
    }

    .public-content {
      flex: 1;
      display: grid;
      grid-template-rows: 1fr;
    }

    router-outlet {
      display: none;
    }
  `,
})
export class PublicAppearanceLayoutComponent {}
