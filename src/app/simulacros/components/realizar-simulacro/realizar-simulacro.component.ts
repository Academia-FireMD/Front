import { animate, style, transition, trigger } from '@angular/animations';
import {
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { ConfirmationService } from 'primeng/api';
import { finalize, firstValueFrom, Subscription, tap } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  SimulacroCompraIntento,
  SimulacroCompraIntentoService,
} from '../../../compras/simulacro-compra-intento.service';
import {
  ComprarSimulacroCofResponse,
  Examen,
} from '../../../examen/models/examen.model';
import { ExamenesService } from '../../../examen/servicios/examen.service';
import { AuthService } from '../../../services/auth.service';
import { Usuario } from '../../../shared/models/user.model';
import {
  CPBA_CAMPANA_DURACION_MINUTOS,
  fechaHoraMadrid,
  formatearCuentaAtras,
  horaMadrid,
} from '../../cpba/cpba-campana';

@Component({
  selector: 'app-realizar-simulacro',
  templateUrl: './realizar-simulacro.component.html',
  styleUrl: './realizar-simulacro.component.scss',
  animations: [
    trigger('fadeInOut', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('300ms', style({ opacity: 1 })),
      ]),
      transition(':leave', [animate('300ms', style({ opacity: 0 }))]),
    ]),
  ],
})
export class RealizarSimulacroComponent implements OnInit, OnDestroy {
  activedRoute = inject(ActivatedRoute);
  examenService = inject(ExamenesService);
  router = inject(Router);
  confirmationService = inject(ConfirmationService);
  toastr = inject(ToastrService);
  authService = inject(AuthService);
  fb = inject(FormBuilder);
  private readonly intentoService = inject(SimulacroCompraIntentoService);

  lastLoadedExamen = signal<Examen | null>(null);
  public campanaCpba = computed(() => this.lastLoadedExamen()?.cpba ?? null);
  public esCampanaCpba = computed(() => !!this.campanaCpba());
  private campanaTimer: ReturnType<typeof setInterval> | null = null;
  private readonly transicionesCampana = new Set<string>();
  public statusLoad: 'non_loaded' | 'not_found' | 'loaded' = 'non_loaded';
  public iniciando: boolean = false;
  public countdown: number = 3;
  public registroDialogVisible: boolean = false;
  public loginDialogVisible: boolean = false;
  public mostrarRegistro: boolean = true; // Para alternar entre login y registro
  public codigoAccesoDialogVisible: boolean = false;
  public codigoAccesoForm: FormGroup;
  public codigoError: boolean = false;
  public simulacroUrl: string = '';

  // ── Compra in-app del simulacro (1-clic COF) ──────────────────────────────
  /** Diálogo "compra este simulacro" (se abre al iniciar sin acceso y comprable). */
  public compraDialogVisible: boolean = false;
  /** true mientras el backend cobra el COF (~2,5-5s). Botón spinner/disabled. */
  public comprandoSimulacro = signal(false);
  /** Diálogo de fallback "complétalo en la tienda" (sin COF usable o rechazo). */
  public checkoutDialogVisible: boolean = false;
  public checkoutMensaje: string = '';
  public checkoutEsRechazo: boolean = false;
  public checkoutWooProductId: string | null = null;
  /** Intento durable compartido con la tienda para este usuario y simulacro. */
  public compraIntento = signal<SimulacroCompraIntento | null>(null);

  // Usuario actual
  public currentUser = signal<Usuario | null>(null);
  private userSubscription: Subscription | null = null;

  constructor() {
    this.loadRouteData();
    this.codigoAccesoForm = this.fb.group({
      codigo: [
        '',
        [Validators.required, Validators.minLength(6), Validators.maxLength(6)],
      ],
    });
  }

  ngOnInit(): void {
    // Suscribirse a los cambios del usuario actual
    this.userSubscription = this.authService.currentUser$.subscribe((user) => {
      this.currentUser.set(user);
    });
  }

  ngOnDestroy(): void {
    // Limpiar suscripciones y reloj de campaña
    if (this.userSubscription) {
      this.userSubscription.unsubscribe();
    }
    this.detenerRelojCampana();
  }

  private detenerRelojCampana(): void {
    if (this.campanaTimer) {
      clearInterval(this.campanaTimer);
      this.campanaTimer = null;
    }
  }

  private iniciarRelojCampana(): void {
    this.detenerRelojCampana();
    if (!this.campanaCpba()) return;
    this.revisarTransicionesCampana();
    this.campanaTimer = setInterval(
      () => this.revisarTransicionesCampana(),
      1000,
    );
  }

  private revisarTransicionesCampana(): void {
    const cpba = this.campanaCpba();
    if (!cpba) return;
    const ahora = Date.now();
    const disparar = (clave: string, condicion: boolean) => {
      if (!condicion || this.transicionesCampana.has(clave)) return;
      this.transicionesCampana.add(clave);
      void this.recargarExamenCampana();
    };
    disparar(
      'apertura',
      cpba.estado === 'ESPERA' && ahora >= new Date(cpba.apertura).getTime(),
    );
    disparar(
      'cierre',
      (cpba.estado === 'DISPONIBLE' || cpba.estado === 'EN_CURSO') &&
        ahora >= new Date(cpba.cierre).getTime(),
    );
    disparar(
      'fin',
      cpba.estado === 'EN_CURSO' &&
        !!cpba.fin &&
        ahora >= new Date(cpba.fin).getTime(),
    );
  }

  private async recargarExamenCampana(): Promise<void> {
    const examenId = this.lastLoadedExamen()?.id;
    if (!examenId) return;
    try {
      const examen = await firstValueFrom(
        this.examenService.getSimulacroById$(examenId),
      );
      if (examen) {
        this.lastLoadedExamen.set(examen);
        this.statusLoad = 'loaded';
        if (this.campanaCpba()) this.iniciarRelojCampana();
      }
    } catch (error) {
      console.error('Error al actualizar el estado de la campaña CPBA:', error);
    }
  }

  private async loadRouteData() {
    try {
      const { idExamen } = await firstValueFrom(this.activedRoute.params);

      // Simular un tiempo de carga para mostrar la animación
      await new Promise((resolve) => setTimeout(resolve, 1500));

      await firstValueFrom(
        this.examenService.getSimulacroById$(idExamen).pipe(
          tap((examen) => {
            if (examen) {
              this.lastLoadedExamen.set(examen);
              this.statusLoad = 'loaded';

              // Generar URL para compartir
              const baseUrl = window.location.origin;
              this.simulacroUrl = `${baseUrl}/simulacros/realizar-simulacro/${idExamen}`;
              if (this.campanaCpba()) this.iniciarRelojCampana();
            } else {
              this.statusLoad = 'not_found';
            }
          }),
        ),
      );
    } catch (error) {
      console.error('Error al cargar el simulacro:', error);
      this.statusLoad = 'not_found';
    }
  }

  public async iniciarSimulacro() {
    if (!this.lastLoadedExamen()) return;

    if (this.esCampanaCpba()) {
      await this.iniciarSimulacroCampana();
      return;
    }

    // Si el usuario ya está autenticado, verificar acceso
    if (this.currentUser()) {
      await this.verificarYProcederConSimulacro();
    } else {
      // Mostrar diálogo de registro/login
      this.mostrarRegistro = true; // Por defecto mostrar registro
      this.mostrarDialogoRegistro();
    }
  }

  public onCpbaIniciar(): void {
    void this.iniciarSimulacroCampana();
  }

  public onCpbaContinuar(): void {
    void this.continuarSimulacroCampana();
  }

  public onCpbaVerResultados(): void {
    this.verResultadosCampana();
  }

  public onCpbaIniciarSesion(): void {
    this.mostrarRegistro = false;
    this.registroDialogVisible = true;
  }

  private async iniciarSimulacroCampana(): Promise<void> {
    const cpba = this.campanaCpba();
    if (!cpba) return;
    if (!this.currentUser()) {
      this.onCpbaIniciarSesion();
      return;
    }
    switch (cpba.estado) {
      case 'DISPONIBLE':
        this.confirmarInicioCampana();
        return;
      case 'EN_CURSO':
        await this.continuarSimulacroCampana();
        return;
      case 'RESULTADOS':
        this.verResultadosCampana();
        return;
      case 'ENTREGADO':
        if (this.resultadosDisponiblesCampana()) {
          this.verResultadosCampana();
        }
        return;
      default:
        return;
    }
  }

  private confirmarInicioCampana(): void {
    const cpba = this.campanaCpba();
    if (!cpba) return;
    const ahora = Date.now();
    const aperturaMs = new Date(cpba.apertura).getTime();
    const cierreMs = new Date(cpba.cierre).getTime();
    if (ahora < aperturaMs) {
      this.toastr.info('El examen todavía no ha abierto.');
      return;
    }
    if (ahora >= cierreMs) {
      this.toastr.info('El examen ha cerrado.');
      void this.recargarExamenCampana();
      return;
    }
    const restante = cierreMs - ahora;
    let mensaje =
      'Este examen es de intento único. Una vez iniciado no podrás repetirlo ni volver a empezar.';
    if (restante <= CPBA_CAMPANA_DURACION_MINUTOS * 60 * 1000) {
      mensaje += ` Al comenzar ahora dispondrás de ${formatearCuentaAtras(restante)} exactos hasta el cierre (${horaMadrid(cpba.cierre)}).`;
    } else {
      mensaje += ` Tendrás hasta 60 minutos, con cierre improrrogable el ${fechaHoraMadrid(cpba.cierre)}.`;
    }
    this.confirmationService.confirm({
      message: mensaje,
      header: 'Comenzar examen CPBA',
      icon: 'pi pi-exclamation-triangle',
      rejectButtonStyleClass: 'p-button-outlined',
      acceptLabel: 'Sí, comenzar',
      rejectLabel: 'Cancelar',
      accept: () => {
        void this.comenzarExamenCampana();
      },
    });
  }

  private async comenzarExamenCampana(): Promise<void> {
    if (this.iniciando) return;
    this.iniciando = true;
    await this.comenzarExamen();
  }

  private async continuarSimulacroCampana(): Promise<void> {
    const cpba = this.campanaCpba();
    if (!cpba) return;
    if (!this.currentUser()) {
      this.onCpbaIniciarSesion();
      return;
    }
    const limite = cpba.fin ?? cpba.cierre;
    if (Date.now() >= new Date(limite).getTime()) {
      this.toastr.info('El tiempo de tu intento ha finalizado.');
      void this.recargarExamenCampana();
      return;
    }
    if (this.iniciando) return;
    this.iniciando = true;
    await this.comenzarExamen();
  }

  private resultadosDisponiblesCampana(): boolean {
    const cpba = this.campanaCpba();
    if (!cpba) return false;
    if (cpba.estado === 'RESULTADOS') return true;
    return (
      cpba.estado === 'ENTREGADO' &&
      Date.now() >= new Date(cpba.cierre).getTime()
    );
  }

  private verResultadosCampana(): void {
    const examen = this.lastLoadedExamen();
    const cpba = this.campanaCpba();
    if (!examen || !cpba) return;
    if (!cpba.testId) {
      this.toastr.error('No hay resultados disponibles para este examen.');
      return;
    }
    if (!this.resultadosDisponiblesCampana()) {
      this.toastr.info('Los resultados se mostrarán cuando cierre el examen.');
      return;
    }
    void this.router.navigate([
      '/simulacros/resultado',
      examen.id,
      cpba.testId,
    ]);
  }

  /**
   * Verifica el acceso del usuario y procede según las condiciones del simulacro
   */
  private async verificarYProcederConSimulacro() {
    if (this.esCampanaCpba()) return;
    try {
      const examenId = this.lastLoadedExamen()?.id;
      if (!examenId) return;

      // Verificar acceso por consumible
      const accesoInfo = await firstValueFrom(
        this.examenService.verificarAccesoSimulacro$(examenId),
      );

      if (!accesoInfo.tieneAcceso) {
        // Sin acceso: si el simulacro está vinculado a un producto WC, ofrecer la
        // compra in-app (1-clic COF). Si no, no es comprable → mensaje informativo.
        if (this.lastLoadedExamen()?.woocommerceProductId) {
          if (this.prepararIntentoCompra()) {
            this.compraDialogVisible = true;
          }
        } else {
          this.toastr.error(
            'No tienes acceso a este simulacro y no está disponible para compra con un precio válido.',
            'Sin acceso',
          );
        }
        return;
      }

      // Si tiene acceso y necesita código, mostrarlo
      if (accesoInfo.necesitaCodigo) {
        this.mostrarDialogoCodigoAcceso();
      } else {
        // Si no necesita código, iniciar directamente
        this.confirmarInicioSimulacro();
      }
    } catch (error) {
      console.error('Error al verificar acceso:', error);
      this.toastr.error('Error al verificar acceso al simulacro', 'Error');
    }
  }

  // ── Compra in-app del simulacro (1-clic COF) ──────────────────────────────

  /**
   * Compra el simulacro en 1 clic contra el COF del alumno (tarjeta guardada).
   * Reutiliza la clave y precio durables para la pareja usuario/simulacro. Los
   * intentos enviados sobreviven reintentos, navegación y recarga.
   * Money-critical: el backend no concede el consumible salvo cobro confirmado.
   */
  public comprarSimulacro(): void {
    if (this.comprandoSimulacro()) return;
    const examen = this.lastLoadedExamen();
    const examenId = examen?.id;
    const usuarioId = this.currentUser()?.id;
    if (!examenId || !usuarioId) return;

    let intento: SimulacroCompraIntento;
    try {
      intento = this.intentoService.obtenerOCrear(
        usuarioId,
        examenId,
        examen?.precioSimulacro,
      );
      this.compraIntento.set(intento);
    } catch (error) {
      this.toastr.error(
        error instanceof Error
          ? error.message
          : 'No se pudo recuperar el intento de compra.',
        'Compra no iniciada',
      );
      return;
    }

    this.comprandoSimulacro.set(true);
    this.examenService
      .comprarSimulacroCof$(
        examenId,
        intento.idempotencyKey,
        intento.importeConfirmado,
        {
          omitirLecturaFiscalInicial: intento.enviado,
          antesDeEnviar: () => this.intentoService.marcarEnviado(intento),
        },
      )
      .pipe(finalize(() => this.comprandoSimulacro.set(false)))
      .subscribe({
        next: (res) => {
          this.manejarRespuestaCompra(intento, res);
        },
        error: () => {
          // Fallo HTTP no clasificado (red/500). Reintentable: re-habilita el botón.
          this.toastr.error(
            'No se pudo procesar la compra, inténtalo de nuevo.',
            'Error',
          );
        },
      });
  }

  private manejarRespuestaCompra(
    intento: SimulacroCompraIntento,
    res: ComprarSimulacroCofResponse,
  ): void {
    if (res.success) {
      this.finalizarIntentoCompra(intento);
      this.compraDialogVisible = false;
      this.toastr.success(
        res.mensaje || 'Compra realizada. Ya tienes acceso.',
        'Compra realizada',
      );
      // Re-verificar acceso: el consumible ya existe → continúa el flujo normal
      // (código de acceso si lo requiere, o confirmación de inicio).
      this.verificarYProcederConSimulacro();
      return;
    }
    if ('requiereCheckout' in res) {
      // Respuesta neutral: el servidor certifica que no se inició una captura.
      this.finalizarIntentoCompra(intento);
      this.abrirCheckout(res.wooProductId, res.mensaje, false);
      return;
    }
    switch (res.error) {
      case 'PAGO_RECHAZADO':
        // Decline certificado: el siguiente intento puede usar otra clave.
        this.finalizarIntentoCompra(intento);
        this.abrirCheckout(
          res.wooProductId ??
            this.lastLoadedExamen()?.woocommerceProductId ??
            null,
          res.mensaje ||
            'Tu tarjeta fue rechazada. Cómpralo en la tienda con otra tarjeta.',
          true,
        );
        return;
      case 'ERROR_TEMPORAL':
        // Ambiguo: conservar key e importe para resolver el mismo intento.
        this.toastr.warning(
          res.mensaje ||
            'Estamos verificando tu pago. Si se completó, tendrás acceso en unos minutos.',
          'Pago en verificación',
        );
        return;
    }
  }

  private prepararIntentoCompra(): boolean {
    const examen = this.lastLoadedExamen();
    const usuarioId = this.currentUser()?.id;
    if (!examen?.id || !usuarioId) {
      this.toastr.error(
        'No se pudo identificar al alumno o simulacro para la compra.',
        'Compra no iniciada',
      );
      return false;
    }
    try {
      this.compraIntento.set(
        this.intentoService.obtenerOCrear(
          usuarioId,
          examen.id,
          examen.precioSimulacro,
        ),
      );
      return true;
    } catch (error) {
      this.toastr.error(
        error instanceof Error
          ? error.message
          : 'No se pudo recuperar el intento de compra.',
        'Compra no iniciada',
      );
      return false;
    }
  }

  private finalizarIntentoCompra(intento: SimulacroCompraIntento): void {
    try {
      this.intentoService.finalizar(intento);
      if (this.compraIntento()?.idempotencyKey === intento.idempotencyKey) {
        this.compraIntento.set(null);
      }
    } catch {
      // Conservarlo permite que el servidor devuelva el replay sin nuevo cobro.
      this.toastr.warning(
        'La compra se confirmó, pero no se pudo cerrar el intento local. No inicies otra compra.',
        'Compra confirmada',
      );
    }
  }

  private abrirCheckout(
    wooProductId: string | null,
    mensaje: string,
    esRechazo: boolean,
  ): void {
    this.compraDialogVisible = false;
    this.checkoutWooProductId = wooProductId;
    this.checkoutMensaje = mensaje;
    this.checkoutEsRechazo = esRechazo;
    this.checkoutDialogVisible = true;
  }

  /** Abre el checkout de WC pre-cargado con el producto del simulacro. */
  public completarEnTienda(): void {
    if (!this.checkoutWooProductId) return;
    window.open(
      `${environment.wooCommerceUrl}?add-to-cart=${this.checkoutWooProductId}`,
      '_blank',
    );
    this.checkoutDialogVisible = false;
  }

  public mostrarDialogoRegistro(): void {
    this.registroDialogVisible = true;
  }

  public async onRegistroCompleto(userData: {
    email: string;
    password: string;
  }): Promise<void> {
    this.registroDialogVisible = false;

    try {
      // Realizar login automático con los datos del registro
      await firstValueFrom(
        this.authService.login$(userData.email, userData.password),
      );

      this.toastr.success('Has iniciado sesión correctamente', 'Bienvenido');

      // Continuar con la verificación de acceso
      this.continuarTrasAutenticacion();
    } catch (error) {
      console.error('Error al iniciar sesión automáticamente:', error);
      this.toastr.error('No se pudo iniciar sesión automáticamente', 'Error');
    }
  }

  public onLoginCompleto(): void {
    this.registroDialogVisible = false;

    this.toastr.success('Has iniciado sesión correctamente', 'Bienvenido');

    // Continuar con la verificación de acceso
    this.continuarTrasAutenticacion();
  }

  private continuarTrasAutenticacion(): void {
    setTimeout(() => {
      if (this.esCampanaCpba()) {
        void this.recargarExamenCampana();
      } else {
        void this.verificarYProcederConSimulacro();
      }
    }, 500);
  }

  public toggleRegistroLogin(): void {
    this.mostrarRegistro = !this.mostrarRegistro;
  }

  public mostrarDialogoCodigoAcceso(): void {
    this.codigoAccesoForm.reset();
    this.codigoError = false;
    this.codigoAccesoDialogVisible = true;
  }

  public cerrarDialogoCodigoAcceso(): void {
    this.codigoAccesoDialogVisible = false;
  }

  public async verificarCodigoAcceso(): Promise<void> {
    if (this.codigoAccesoForm.invalid) {
      this.codigoAccesoForm.markAllAsTouched();
      return;
    }

    const codigo = this.codigoAccesoForm.get('codigo')?.value;

    try {
      // Verificar el código de acceso
      const examenId = this.lastLoadedExamen()?.id;
      const verificado = await firstValueFrom(
        this.examenService.verificarCodigoAcceso$(examenId as number, codigo),
      );

      if (verificado) {
        this.codigoAccesoDialogVisible = false;
        this.confirmarInicioSimulacro(codigo);
      } else {
        this.codigoError = true;
      }
    } catch (error) {
      console.error('Error al verificar el código de acceso:', error);
      this.codigoError = true;
    }
  }

  public cerrarSesion(): void {
    this.confirmationService.confirm({
      message: '¿Estás seguro de que deseas cerrar sesión?',
      header: 'Cerrar Sesión',
      icon: 'pi pi-sign-out',
      acceptLabel: 'Sí, cerrar sesión',
      rejectLabel: 'Cancelar',
      accept: async () => {
        try {
          await firstValueFrom(this.authService.logout$());
          this.toastr.info('Has cerrado sesión correctamente');
        } catch (error) {
          console.error('Error al cerrar sesión:', error);
          this.toastr.error('Error al cerrar sesión');
        }
      },
    });
  }

  private confirmarInicioSimulacro(codigo?: string): void {
    this.confirmationService.confirm({
      message:
        '¿Estás listo para comenzar el simulacro? Una vez iniciado, el tiempo comenzará a contar.',
      header: 'Comenzar Simulacro',
      icon: 'pi pi-play',
      rejectButtonStyleClass: 'p-button-outlined',
      acceptLabel: 'Comenzar',
      rejectLabel: 'Cancelar',
      accept: () => {
        this.startCountdown(codigo);
      },
    });
  }

  private startCountdown(codigo?: string) {
    this.iniciando = true;
    this.countdown = 3;

    const interval = setInterval(() => {
      this.countdown--;

      if (this.countdown <= 0) {
        clearInterval(interval);
        this.comenzarExamen(codigo);
      }
    }, 1000);
  }

  private async comenzarExamen(codigo?: string) {
    try {
      if (!this.lastLoadedExamen() || !this.currentUser()) {
        throw new Error('No hay examen cargado o usuario autenticado');
      }

      const examenId = this.lastLoadedExamen()?.id;
      const response = await firstValueFrom(
        this.examenService.startSimulacro$(examenId as number, codigo),
      );
      const testId = response?.id ?? response?.test?.id ?? response?.testId;

      if (response && testId) {
        const url =
          '/simulacros/realizar-simulacro/' + examenId + '/completar/' + testId;
        // Navegar al componente de completar test con el ID del test creado
        this.router.navigate([url]);
      } else {
        throw new Error('No se pudo iniciar el examen');
      }
    } catch (error) {
      console.error('Error al iniciar el examen:', error);
      this.toastr.error(
        'Ha ocurrido un error al iniciar el simulacro',
        'Error',
      );
      this.iniciando = false;
    }
  }

  public getNombreUsuario(): string {
    const user = this.currentUser();
    if (!user) return '';

    if (user.nombre && user.apellidos) {
      return `${user.nombre} ${user.apellidos}`;
    } else if (user.nombre) {
      return user.nombre;
    } else {
      return user.email;
    }
  }
}
