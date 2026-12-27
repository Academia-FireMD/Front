import { environment } from '../../../environments/environment';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  OnDestroy,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import type {
  CampanaCpba,
  EstadoCampanaCpba,
} from '../../examen/models/examen.model';
import {
  esTramoFinalCampana,
  etiquetaEstadoCampana,
  fechaHoraMadrid,
  formatearCuentaAtras,
  restanteMs,
  resultadosCampanaDisponibles,
} from './cpba-campana';

@Component({
  selector: 'app-cpba-campana-panel',
  standalone: true,
  imports: [ButtonModule],
  templateUrl: './cpba-campana-panel.component.html',
  styleUrl: './cpba-campana-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CpbaCampanaPanelComponent implements OnInit, OnDestroy {
  readonly cpba = input<CampanaCpba | null>(null);
  readonly autenticado = input(false);
  readonly bloqueada = input(false);
  readonly mensajeBloqueo = input<string | null>(null);
  readonly cargando = input(false);
  readonly mostrarVolverFicha = input(true);

  readonly inscripcion =
    environment.wordpressUrl + '/producto/simulacro-cpba-gratis-2026/';
  readonly iniciar = output<void>();
  readonly continuar = output<void>();
  readonly verResultados = output<void>();
  readonly iniciarSesion = output<void>();
  readonly volverFicha = output<void>();

  private readonly ahoraSignal = signal(Date.now());
  private intervalo: ReturnType<typeof setInterval> | null = null;

  readonly estado = computed<EstadoCampanaCpba>(
    () => this.cpba()?.estado ?? 'SIN_ACCESO',
  );
  readonly etiquetaEstado = computed(() =>
    etiquetaEstadoCampana(this.estado()),
  );
  readonly aperturaMs = computed(() =>
    this.cpba() ? new Date(this.cpba()!.apertura).getTime() : 0,
  );
  readonly cierreMs = computed(() =>
    this.cpba() ? new Date(this.cpba()!.cierre).getTime() : 0,
  );
  readonly finMs = computed(() => {
    const fin = this.cpba()?.fin;
    if (!fin) return null;
    const ms = new Date(fin).getTime();
    return Number.isNaN(ms) ? null : ms;
  });
  readonly cierreAlcanzado = computed(
    () => this.cierreMs() > 0 && this.ahoraSignal() >= this.cierreMs(),
  );

  constructor() {
    // Mantiene el reloj local actualizado con un tick propio del panel.
    this.intervalo = setInterval(() => this.ahoraSignal.set(Date.now()), 1000);
  }

  ngOnInit(): void {
    this.ahoraSignal.set(Date.now());
  }

  ngOnDestroy(): void {
    if (this.intervalo) {
      clearInterval(this.intervalo);
      this.intervalo = null;
    }
  }

  readonly fechaApertura = computed(() =>
    fechaHoraMadrid(this.cpba()?.apertura),
  );
  readonly fechaCierre = computed(() => fechaHoraMadrid(this.cpba()?.cierre));
  readonly fechaFin = computed(() => fechaHoraMadrid(this.cpba()?.fin));

  readonly titulo = computed(() => {
    switch (this.estado()) {
      case 'SIN_ACCESO':
        return 'Acceso restringido';
      case 'ESPERA':
        return 'Inscripción confirmada';
      case 'DISPONIBLE':
        return 'Examen disponible';
      case 'EN_CURSO':
        return 'Examen en curso';
      case 'ENTREGADO':
        return 'Entrega registrada';
      case 'CERRADO':
        return 'Examen cerrado';
      case 'RESULTADOS':
        return 'Resultados disponibles';
      default:
        return 'Simulacro CPBA';
    }
  });

  readonly icono = computed(() => {
    switch (this.estado()) {
      case 'SIN_ACCESO':
      case 'CERRADO':
        return 'pi pi-lock';
      case 'ESPERA':
        return 'pi pi-clock';
      case 'DISPONIBLE':
        return 'pi pi-play';
      case 'EN_CURSO':
        return 'pi pi-hourglass';
      case 'ENTREGADO':
        return 'pi pi-check-circle';
      case 'RESULTADOS':
        return 'pi pi-chart-bar';
      default:
        return 'pi pi-lock';
    }
  });

  readonly cuentaAtras = computed(() => {
    const objetivo = this.objetivoCuentaAtras();
    if (!objetivo) return '00:00:00';
    return formatearCuentaAtras(restanteMs(objetivo, this.ahoraSignal()));
  });

  readonly etiquetaCuentaAtras = computed(() => {
    switch (this.estado()) {
      case 'ESPERA':
        return 'Faltan para la apertura';
      case 'DISPONIBLE':
        return 'Tiempo restante hasta el cierre';
      case 'EN_CURSO':
        return 'Tiempo restante de tu intento';
      case 'ENTREGADO':
        return 'Los resultados se publican en';
      default:
        return '';
    }
  });

  readonly mostrarCuentaAtras = computed(
    () =>
      !!this.objetivoCuentaAtras() &&
      (this.estado() !== 'ESPERA' || this.ahoraSignal() < this.aperturaMs()),
  );

  readonly puedeVerResultados = computed(() => {
    const cpba = this.cpba();
    if (!cpba?.testId) return false;
    return (
      this.estado() !== 'CERRADO' &&
      resultadosCampanaDisponibles(cpba, this.ahoraSignal())
    );
  });

  readonly mostrarComprobante = computed(
    () => this.estado() === 'ENTREGADO' || this.estado() === 'RESULTADOS',
  );

  readonly tramoFinal = computed(() => {
    const cpba = this.cpba();
    if (!cpba || this.estado() !== 'DISPONIBLE') return false;
    const ahora = this.ahoraSignal();
    return (
      restanteMs(cpba.cierre, ahora) > 0 &&
      esTramoFinalCampana(cpba.cierre, ahora)
    );
  });

  protected readonly finAlcanzado = computed(() => {
    const fin = this.finMs();
    return fin !== null && this.ahoraSignal() >= fin;
  });

  readonly mensaje = computed(() => {
    switch (this.estado()) {
      case 'SIN_ACCESO':
        return `Si tu plan incluye simulacros o ya te apuntaste, entra con tu cuenta. También puedes inscribirte gratis en la web de la academia.`;
      case 'ESPERA':
        return `${this.ahoraSignal() < this.aperturaMs() ? 'Ya tienes acceso. Vuelve a esta ficha cuando abra el examen.' : 'Estamos validando las preguntas. Tu intento sigue disponible y el reloj aún no ha empezado.'}`;
      case 'DISPONIBLE':
        return `El examen está abierto. Al comenzar tendrás hasta 60 minutos. El examen se entregará automáticamente al cierre.`;
      case 'EN_CURSO':
        if (this.finAlcanzado()) {
          return `El tiempo de tu intento ha finalizado. El examen se cerrará definitivamente el ${this.fechaCierre()}.`;
        }
        return `Tu intento único está en curso. Puedes continuar donde lo dejaste hasta el ${this.fechaFin() || this.fechaCierre()}.`;
      case 'ENTREGADO':
        if (this.puedeVerResultados()) {
          return 'Tu entrega está registrada y el examen ya ha cerrado. Puedes consultar tus resultados.';
        }
        return `Hemos registrado tu entrega. Los resultados solo se mostrarán cuando cierre el examen, el ${this.fechaCierre()}.`;
      case 'CERRADO':
        if (!this.autenticado() && !this.bloqueada()) {
          return 'El examen ha cerrado. Si lo hiciste, inicia sesión para ver tus resultados.';
        }
        return 'El plazo de realización ha finalizado. No es posible iniciar ni continuar el examen.';
      case 'RESULTADOS':
        return 'El examen ha cerrado. Tus resultados ya están disponibles.';
      default:
        return '';
    }
  });

  readonly textoResultados = computed(() => {
    if (this.puedeVerResultados())
      return 'Los resultados ya están disponibles.';
    if (this.estado() === 'ENTREGADO') {
      return `Disponibles tras el cierre del ${this.fechaCierre()}.`;
    }
    return '';
  });

  private objetivoCuentaAtras(): string | null | undefined {
    const cpba = this.cpba();
    if (!cpba) return null;
    switch (this.estado()) {
      case 'ESPERA':
        return cpba.apertura;
      case 'DISPONIBLE':
        return cpba.cierre;
      case 'EN_CURSO':
        return cpba.fin ?? cpba.cierre;
      case 'ENTREGADO':
        return this.cierreAlcanzado() ? null : cpba.cierre;
      default:
        return null;
    }
  }
}
