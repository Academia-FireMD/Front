import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { firstValueFrom } from 'rxjs';
import { hasCampusSession } from '../../../guards/campus-session.guard';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-navigation-status',
  standalone: true,
  imports: [ButtonModule, RouterLink],
  template: `
    <main>
      <section class="p-card" aria-labelledby="navigation-title">
        <h1 id="navigation-title">
          {{
            denied ? 'No tienes acceso a esta sección' : 'Página no encontrada'
          }}
        </h1>
        @if (signedIn && profileDenied) {
          <button type="button" pButton (click)="changeAccount()">
            Cambiar de cuenta
          </button>
        } @else {
          <a pButton [routerLink]="signedIn ? '/app/profile' : '/auth/login'">{{
            signedIn ? 'Ir a mi perfil' : 'Iniciar sesión'
          }}</a>
        }
      </section>
    </main>
  `,
  styles: `
    main {
      min-height: 100dvh;
      display: grid;
      align-content: center;
      justify-items: center;
      padding: 1rem;
    }
    section {
      width: min(100%, 32rem);
      padding: clamp(1.25rem, 4vw, 2rem);
    }
    h1 {
      font-size: clamp(1.5rem, 4vw, 2rem);
      margin: 0 0 1.5rem;
    }
    .p-button {
      min-height: 44px;
    }
  `,
})
export class NavigationStatusComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected get signedIn() {
    return hasCampusSession(this.auth);
  }

  protected get denied() {
    return this.route.snapshot.data['estado'] === 'denegado';
  }

  protected get profileDenied() {
    return (
      this.denied &&
      this.route.snapshot.queryParamMap.get('origen') === 'perfil'
    );
  }

  protected async changeAccount() {
    await firstValueFrom(this.auth.logout$());
    await this.router.navigate(['/auth/login']);
  }
}
