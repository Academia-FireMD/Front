import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { catchError, firstValueFrom, of } from 'rxjs';
import type { CampanaCpba } from '../../../examen/models/examen.model';
import { ExamenesService } from '../../../examen/servicios/examen.service';
import { TestService } from '../../../services/test.service';
import {
  esExamenCampanaCpba,
  resultadosCampanaDisponibles,
} from '../../cpba/cpba-campana';

@Component({
  selector: 'app-completar-test-simulacro',
  templateUrl: './completar-test-simulacro.component.html',
  styleUrl: './completar-test-simulacro.component.scss',
})
export class CompletarTestSimulacroComponent {
  activedRoute = inject(ActivatedRoute);
  router = inject(Router);
  toastr = inject(ToastrService);
  examenService = inject(ExamenesService);
  testExamenService = inject(TestService);

  public idExamen: number | null = null;
  public idTest: number | null = null;
  public loading: boolean = true;
  public error: boolean = false;
  public esCampanaCpba: boolean = false;
  public campanaCpba: CampanaCpba | null = null;
  public bloqueoCampana: boolean = false;
  public mensajeBloqueoCampana: string | null = null;

  constructor(public location: Location) {
    this.loadRouteData();
  }

  private async loadRouteData() {
    try {
      const { idExamen, idTest } = await firstValueFrom(
        this.activedRoute.params,
      );

      if (!idExamen || !idTest) {
        this.error = true;
        this.loading = false;
        this.toastr.error('Parámetros de ruta inválidos', 'Error');
        return;
      }

      this.idExamen = Number(idExamen);
      this.idTest = Number(idTest);

      const [test, examen] = await Promise.all([
        firstValueFrom(this.testExamenService.getTestById(this.idTest)),
        firstValueFrom(
          this.examenService
            .getSimulacroById$(this.idExamen)
            .pipe(catchError(() => of(null))),
        ),
      ]);

      const cpba = examen?.cpba;
      if (examen && cpba && esExamenCampanaCpba(examen)) {
        this.validarCampanaCpba(cpba, test);
      }

      this.loading = false;
    } catch (error) {
      console.error('Error al cargar los datos de la ruta:', error);
      this.error = true;
      this.loading = false;
      this.toastr.error(
        'No se pudieron cargar los datos del simulacro',
        'Error',
      );
    }
  }

  private validarCampanaCpba(cpba: CampanaCpba, test: unknown): void {
    this.campanaCpba = cpba;
    const testCargado = test as { id?: number; status?: string } | null;
    const idTestExamen = testCargado?.id ?? this.idTest;
    const finAlcanzado =
      !!cpba.fin && Date.now() >= new Date(cpba.fin).getTime();
    const permitido =
      cpba.estado === 'EN_CURSO' &&
      (!cpba.testId || cpba.testId === idTestExamen) &&
      !finAlcanzado;
    if (permitido) {
      this.esCampanaCpba = true;
      return;
    }
    this.bloqueoCampana = true;
    if (cpba.estado === 'EN_CURSO' && finAlcanzado) {
      this.mensajeBloqueoCampana =
        'El tiempo de tu intento ha finalizado. Consulta la ficha del examen para ver el estado de tu entrega.';
    } else if (cpba.testId && idTestExamen && cpba.testId !== idTestExamen) {
      this.mensajeBloqueoCampana =
        'Este intento no corresponde al examen CPBA en curso.';
    } else if (cpba.estado === 'DISPONIBLE') {
      this.mensajeBloqueoCampana =
        'Todavía no has iniciado el examen. Debes comenzarlo desde la ficha del examen.';
    }
  }

  // Método que será llamado cuando el test se complete
  public onTestCompleted(event: any): void {
    if (this.esCampanaCpba) {
      // En campaña, primero mostramos el comprobante de entrega en la ficha;
      // los resultados se abren únicamente cuando el examen ha cerrado.
      void this.router.navigate([
        '/simulacros/realizar-simulacro',
        this.idExamen,
      ]);
      return;
    }
    // Redireccionar a la página de resultados del simulacro
    this.router.navigate(['/simulacros/resultado', this.idExamen, this.idTest]);
  }

  public volverFichaCampana(): void {
    if (!this.idExamen) return;
    void this.router.navigate([
      '/simulacros/realizar-simulacro',
      this.idExamen,
    ]);
  }

  public verResultadosCampana(): void {
    const cpba = this.campanaCpba;
    if (!this.idExamen || !cpba?.testId) return;
    if (cpba.estado !== 'RESULTADOS' && !resultadosCampanaDisponibles(cpba)) {
      return;
    }
    void this.router.navigate([
      '/simulacros/resultado',
      this.idExamen,
      cpba.testId,
    ]);
  }
}
