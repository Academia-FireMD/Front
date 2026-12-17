import { CampusChartThemeService } from '../../../shared/campus-chart-theme.service';
import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { EChartsOption } from 'echarts';
import { Memoize } from 'lodash-decorators';
import { ToastrService } from 'ngx-toastr';
import { MenuItem } from 'primeng/api';
import { firstValueFrom, shareReplay } from 'rxjs';
import {
  EstadoFlashcard,
  FlashcardTest,
} from '../../../shared/models/flashcard.model';
import { TestStatus } from '../../../shared/models/test.model';
import { Rol, Usuario } from '../../../shared/models/user.model';
import {
  FiltroRepeticionFlashcards,
  FlashcardDataService,
} from '../../../services/flashcards.service';
import { ViewportService } from '../../../services/viewport.service';
import { KpiStat } from '../../../shared/components/kpi-stats-cards/kpi-stats-cards.component';
import { AppState } from '../../../store/app.state';
import { selectCurrentUser } from '../../../store/user/user.selectors';
import { getDataFromFlashcards } from '../../../utils/utils';

@Component({
  selector: 'app-test-stats-flashcards',
  templateUrl: './test-stats-flashcards.component.html',
  styleUrl: './test-stats-flashcards.component.scss',
})
export class TestStatsFlashcardsComponent {
  readonly chartTheme = inject(CampusChartThemeService).echarts;
  testService = inject(FlashcardDataService);
  activedRoute = inject(ActivatedRoute);
  router = inject(Router);
  location = inject(Location);
  viewportService = inject(ViewportService);
  store = inject(Store<AppState>);
  private toast = inject(ToastrService);
  private currentUser: Usuario | null = null;
  public repitiendo = false;

  constructor() {
    this.store
      .select(selectCurrentUser)
      .subscribe((usuario) => (this.currentUser = usuario ?? null));
  }

  public getId() {
    return this.activedRoute.snapshot.paramMap.get('id') as string;
  }

  public goBack() {
    return this.activedRoute.snapshot.queryParamMap.get('goBack') === 'true';
  }

  public test$ = this.testService
    .getTestById(Number(this.getId()))
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));
  public stats$ = this.testService
    .getStats(Number(this.getId()))
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  @Memoize()
  getDataFromSeguridad(data: any) {
    return getDataFromFlashcards(data);
  }

  public handleBackButton() {
    if (this.goBack()) {
      this.location.back();
    } else {
      this.router.navigate(['/app/test/alumno/realizar-flash-cards-test']);
    }
  }

  private esAdmin(): boolean {
    if (
      this.currentUser?.rol === Rol.ADMIN ||
      this.currentUser?.rol === Rol.SUPERADMIN
    ) {
      return true;
    }
    return this.activedRoute.snapshot.data?.['expectedRole'] === 'ADMIN';
  }

  public puedeRepetirTest(test: FlashcardTest | null | undefined): boolean {
    if (!test || this.esAdmin()) return false;
    if (test.puedeRepetir === false) return false;
    const origen = (test as any).origenLibrillo;
    if (origen?.modo === 'simulacro') return false;
    if (test.puedeRepetir === true) return true;
    return (
      test.status === TestStatus.FINALIZADO &&
      Array.isArray(test.flashcards) &&
      test.flashcards.length > 0
    );
  }

  public puedeOtraTanda(test: FlashcardTest | null | undefined): boolean {
    return this.puedeRepetirTest(test) && test?.puedeOtraTanda === true;
  }

  public getEstadoCount(stat: any, estado: EstadoFlashcard): number {
    return stat?.estado?.[estado]?.count ?? 0;
  }

  public getTotalRepetible(stat: any): number {
    return (
      this.getEstadoCount(stat, EstadoFlashcard.BIEN) +
      this.getEstadoCount(stat, EstadoFlashcard.MAL) +
      this.getEstadoCount(stat, EstadoFlashcard.REVISAR)
    );
  }

  // Mantén las opciones montadas mientras PrimeNG gestiona el foco y el clic.
  @Memoize()
  public getRepetirMenuItems(stat: any): MenuItem[] {
    const total = this.getTotalRepetible(stat);
    const mal = this.getEstadoCount(stat, EstadoFlashcard.MAL);
    const revisar = this.getEstadoCount(stat, EstadoFlashcard.REVISAR);
    return [
      {
        label: `Todas (${total})`,
        command: () => void this.repetir('TODAS'),
        disabled: total === 0,
      },
      {
        label: `Mal (${mal})`,
        command: () => void this.repetir('MAL'),
        disabled: mal === 0,
      },
      {
        label: `Repasar (${revisar})`,
        command: () => void this.repetir('REVISAR'),
        disabled: revisar === 0,
      },
      {
        label: `Mal y repasar (${mal + revisar})`,
        command: () => void this.repetir('MAL_Y_REVISAR'),
        disabled: mal + revisar === 0,
      },
    ];
  }

  public async repetir(
    filtro: FiltroRepeticionFlashcards = 'TODAS',
  ): Promise<void> {
    if (this.repitiendo) return;
    this.repitiendo = true;
    try {
      const resultado: any = await firstValueFrom(
        this.testService.repetirTest(Number(this.getId()), {
          alcance: 'exacto',
          filtro,
        }),
      );
      if (resultado?.id) {
        this.router.navigate([
          '/app/test/alumno/realizar-flash-cards-test/' + resultado.id,
        ]);
      }
    } catch (error: any) {
      this.toast.error(
        error?.error?.message ||
          error?.message ||
          'No se pudo repetir el bloque.',
        'Error',
      );
    } finally {
      this.repitiendo = false;
    }
  }

  public async otraTandaConMismosAjustes(): Promise<void> {
    if (this.repitiendo) return;
    this.repitiendo = true;
    try {
      const resultado: any = await firstValueFrom(
        this.testService.otraTandaConMismosAjustes(Number(this.getId())),
      );
      if (resultado?.id) {
        this.router.navigate([
          '/app/test/alumno/realizar-flash-cards-test/' + resultado.id,
        ]);
      }
    } catch (error: any) {
      this.toast.error(
        error?.error?.message ||
          error?.message ||
          'No se pudo generar otra tanda.',
        'Error',
      );
    } finally {
      this.repitiendo = false;
    }
  }

  // Métodos para estadísticas
  public getTotalFlashcards(stat: any): number {
    const data = this.getDataFromSeguridad(stat);
    return data.datasets[0].data.reduce((a: number, b: number) => a + b, 0);
  }

  public getAprendidas(stat: any): number {
    const data = this.getDataFromSeguridad(stat);
    return data.datasets[0].data[0] || 0;
  }

  public getRepasar(stat: any): number {
    const data = this.getDataFromSeguridad(stat);
    return data.datasets[0].data[1] || 0;
  }

  public getDificultad(stat: any): number {
    const data = this.getDataFromSeguridad(stat);
    return data.datasets[0].data[2] || 0;
  }

  public getCompletionPercentage(stat: any): number {
    const total = this.getTotalFlashcards(stat);
    if (!total) return 0;
    return Math.round((this.getAprendidas(stat) / total) * 100);
  }

  public getPercentage(
    stat: any,
    type: 'aprendidas' | 'repasar' | 'dificultad',
  ): number {
    const total = this.getTotalFlashcards(stat);
    if (!total) return 0;

    let value: number;
    switch (type) {
      case 'aprendidas':
        value = this.getAprendidas(stat);
        break;
      case 'repasar':
        value = this.getRepasar(stat);
        break;
      case 'dificultad':
        value = this.getDificultad(stat);
        break;
    }

    return Math.round((value / total) * 100);
  }

  getKpiStatsForFlashcards(stat: any): KpiStat[] {
    return [
      {
        value: this.getAprendidas(stat),
        label: 'Aprendidas',
        type: 'correctas',
        icon: 'pi-check',
      },
      {
        value: this.getRepasar(stat),
        label: 'Para Repasar',
        type: 'repasar',
        icon: 'pi-refresh',
      },
      {
        value: this.getDificultad(stat),
        label: 'Con Dificultad',
        type: 'incorrectas',
        icon: 'pi-times',
      },
    ];
  }

  // Configuración del gráfico circular
  public getNotaFinalChartOptions(stat: any): EChartsOption {
    const aprendidas = this.getAprendidas(stat);
    const repasar = this.getRepasar(stat);
    const dificultad = this.getDificultad(stat);

    return {
      series: [
        {
          type: 'pie',
          radius: ['60%', '80%'],
          avoidLabelOverlap: false,
          label: {
            show: false,
          },
          emphasis: {
            scale: false,
          },
          labelLine: {
            show: false,
          },
          animation: false,
          data: [
            {
              value: aprendidas,
              name: 'Aprendidas',
              itemStyle: { color: '#4caf50' },
            },
            {
              value: repasar,
              name: 'Para Repasar',
              itemStyle: { color: '#ff9800' },
            },
            {
              value: dificultad,
              name: 'Con Dificultad',
              itemStyle: { color: '#f44336' },
            },
          ],
        },
      ],
    };
  }
}
