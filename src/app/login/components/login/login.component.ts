import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { FloatLabelModule } from 'primeng/floatlabel';
import { InputTextModule } from 'primeng/inputtext';
import { firstValueFrom } from 'rxjs';
import { AppConfigService } from '../../../services/app-config.service';
import { AuthService } from '../../../services/auth.service';
import { AsyncButtonComponent } from '../../../shared/components/async-button/async-button.component';
import { campusReturnUrl } from '../../../shared/utils/campus-return-url';
import { SharedModule } from '../../../shared/shared.module';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
  standalone: true,
  imports: [
    CommonModule,
    CardModule,
    InputTextModule,
    FormsModule,
    ReactiveFormsModule,
    FloatLabelModule,
    SharedModule,
    RouterModule,
    ButtonModule,
    AsyncButtonComponent,
  ],
})
export class LoginComponent {
  formGroup: FormGroup;

  @Input() mode: 'default' | 'injected' = 'default';
  @Output() loginCompletado = new EventEmitter<void>();

  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private toast: ToastrService,
    private appConfigService: AppConfigService,
  ) {
    this.formGroup = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      contrasenya: ['', Validators.required],
    });
  }

  async login() {
    if (this.formGroup.valid) {
      try {
        const { email, contrasenya } = this.formGroup.value;
        await firstValueFrom(this.auth.login$(email, contrasenya));

        // Re-fetch app-config + modulos tras login. APP_INITIALIZER corrió
        // con la sesión anterior (anon o ex-usuario) y el signal `estadoModulos`
        // puede tener un snapshot stale — sin esto, el alumno seguía viendo
        // tabs de módulos que el SUPERADMIN había deshabilitado mientras el
        // alumno aún no había abierto la app. Bug WL-D detectado en QA
        // 2026-05-25.
        await this.appConfigService.load();

        // Si estamos en modo injected, emitir evento de login completado
        if (this.mode === 'injected') {
          this.loginCompletado.emit();
        } else {
          const destination = campusReturnUrl(
            this.route.snapshot.queryParamMap.get('returnUrl'),
          );
          await this.router.navigateByUrl(destination ?? '/app/profile', {
            replaceUrl: !!destination,
          });
        }
      } catch (error: any) {
        console.error('Login error:', error);

        // Manejar error de cuenta no aprobada
        if (error?.status === 401 && error?.error?.message) {
          this.toast.warning(error.error.message, 'Cuenta no aprobada', {
            timeOut: 8000,
            closeButton: true,
          });
        } else {
          this.toast.error(
            'Error al iniciar sesión. Verifica tus credenciales.',
          );
        }
      }
    }
  }

  cambiarARegistro() {
    if (this.mode === 'default') {
      this.router.navigate(['/auth/registro']);
    } else {
      // Emitir un evento que el padre pueda capturar para cambiar la vista
      this.loginCompletado.emit();
    }
  }
}
