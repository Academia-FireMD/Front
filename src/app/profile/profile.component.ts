import { esSuscripcionVigente } from '../shared/utils/membresia-externa.util';
import {
  Component,
  computed,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { cloneDeep } from 'lodash';
import { ToastrService } from 'ngx-toastr';
import { ConfirmationService } from 'primeng/api';
import { Observable, filter, firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../environments/environment';
import { AccesoConCurso } from '../cursos/models/curso.model';
import { CursosAlumnoService } from '../cursos/services/cursos-alumno.service';
import { ExamenesService } from '../examen/servicios/examen.service';
import { AppConfigService } from '../services/app-config.service';
import { AppearanceService } from '../services/appearance.service';
import { AuthService } from '../services/auth.service';
import {
  MotivoBaja,
  SuscripcionManagementService,
} from '../services/suscripcion-management.service';
import { UserService } from '../services/user.service';
import {
  MadridTutoriasService,
  MadridTutoriaBalance,
} from '../services/madrid-tutorias.service';
import { ViewportService } from '../services/viewport.service';
import { ModuloApp } from '../shared/models/modulo-app.enum';
import {
  getPlanLabel,
  getPlanificacionOposicionLabel,
  Oposicion,
  Suscripcion,
  SuscripcionStatus,
  SuscripcionTipo,
} from '../shared/models/subscription.model';
import { Consumible, Rol, Usuario } from '../shared/models/user.model';
import {
  esAdminOSuperior,
  esSuperadmin,
  etiquetaRol,
} from '../shared/utils/rol.utils';
import { OnboardingData } from '../shared/onboarding-form/onboarding-form.component';
import { AppState } from '../store/app.state';
import * as UserActions from '../store/user/user.actions';
import {
  selectCurrentUser,
  selectUserError,
  selectUserLoading,
} from '../store/user/user.selectors';
import { oposiciones } from '../utils/consts';
import {
  CPBA_CAMPANA_CIERRE_ISO,
  esSkuCampanaCpba,
  fechaHoraMadrid,
} from '../simulacros/cpba/cpba-campana';
import { BajaSuscripcionComponent } from './baja-suscripcion/baja-suscripcion.component';
import { AutoasignacionService } from '../planificacion/services/autoasignacion.service';
import { ConfiguracionPlanificacion } from '../planificacion/models/autoasignacion.model';
import {
  getFranjaPlanificacionLabel,
  getNivelOposicionLabel,
} from '../shared/utils/planificacion-labels.util';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html',
  styleUrls: [
    './profile.component.scss',
    './profile-onboarding.component.scss',
    './profile-layout.component.scss',
  ],
})
export class ProfileComponent implements OnInit, OnDestroy {
  readonly appearance = inject(AppearanceService);
  readonly appearanceOptions = [
    { label: 'Claro', value: 'light', icon: 'pi pi-sun' },
    { label: 'Oscuro', value: 'dark', icon: 'pi pi-moon' },
    { label: 'Sistema', value: 'system', icon: 'pi pi-desktop' },
  ];
  get initialesPerfil(): string {
    return (
      [this.user?.nombre, this.user?.apellidos]
        .filter(Boolean)
        .map((s) => s!.trim().charAt(0))
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'AL'
    );
  }
  private finGuardadoPerfil: Promise<boolean> | null = null;
  private resolverGuardadoPerfil: ((value: boolean) => void) | null = null;
  prepararSalida(): boolean | Promise<boolean> {
    if (this.guardandoPerfil) return this.finGuardadoPerfil || true;
    this.mostrarEdicionPerfil = false;
    this.perfilEdicion = null;
    this.showOnboardingModal = false;
    return true;
  }
  mostrarEdicionPerfil = false;
  perfilEdicion: Usuario | null = null;
  guardandoPerfil = false;
  errorEdicionPerfil = '';
  planificacionesPerfil: {
    planificacion: {
      id: number;
      identificador: string;
      descripcion?: string;
      relevancia?: Oposicion[];
    };
  }[] = [];
  cargandoPlanificacionesPerfil = false;
  errorPlanificacionesPerfil = '';
  readonly accionesPerfil = (s: Suscripcion) =>
    this.getSubscriptionMenuItems(s);
  readonly resultadosPerfil = (c: Consumible) => this.puedeVerResultados(c);

  abrirEdicionPerfil(): void {
    if (!this.user) return;
    this.perfilEdicion = cloneDeep(this.user);
    this.errorEdicionPerfil = '';
    this.mostrarEdicionPerfil = true;
  }
  cerrarEdicionPerfil(): void {
    if (this.guardandoPerfil) return;
    this.mostrarEdicionPerfil = false;
    this.perfilEdicion = null;
    this.errorEdicionPerfil = '';
  }
  async guardarEdicionPerfil(): Promise<void> {
    if (!this.perfilEdicion || this.guardandoPerfil) return;
    const draft = this.perfilEdicion;
    this.guardandoPerfil = true;
    this.finGuardadoPerfil = new Promise(
      (resolve) => (this.resolverGuardadoPerfil = resolve),
    );
    this.errorEdicionPerfil = '';
    try {
      const cambios: Partial<Usuario> = {
        nombre: draft.nombre,
        apellidos: draft.apellidos,
        dni: draft.dni,
        tutorId: draft.tutorId,
        tipoDePlanificacionDuracionDeseada:
          draft.tipoDePlanificacionDuracionDeseada,
        metodoCalificacion: draft.metodoCalificacion,
      };
      if (this.esAdminOSuperior) cambios.esTutor = draft.esTutor;
      await firstValueFrom(this.userService.updateUser(draft.id, cambios));
      this.store.dispatch(UserActions.loadUser());
      this.mostrarEdicionPerfil = false;
      this.perfilEdicion = null;
      this.toastService.success('Perfil actualizado correctamente');
    } catch (error: any) {
      this.errorEdicionPerfil =
        error?.message || 'No se han podido guardar tus datos.';
    } finally {
      this.guardandoPerfil = false;
      this.resolverGuardadoPerfil?.(true);
      this.resolverGuardadoPerfil = null;
      this.finGuardadoPerfil = null;
    }
  }
  async cargarPlanificacionesPerfil(id: number): Promise<void> {
    this.cargandoPlanificacionesPerfil = true;
    this.errorPlanificacionesPerfil = '';
    try {
      this.planificacionesPerfil = await firstValueFrom(
        this.userService.getMyPlanifications$(),
      );
    } catch {
      this.errorPlanificacionesPerfil =
        'No se han podido cargar tus planificaciones.';
    } finally {
      this.cargandoPlanificacionesPerfil = false;
    }
  }
  verPlanificacionPerfil(id: number): void {
    void this.router.navigate(['/app/planificacion/planificacion-mensual', id]);
  }

  readonly getPlanLabel = getPlanLabel;
  readonly getPlanificacionOposicionLabel = getPlanificacionOposicionLabel;
  readonly getFranjaPlanificacionLabel = getFranjaPlanificacionLabel;
  readonly getNivelOposicionLabel = getNivelOposicionLabel;

  @ViewChild(BajaSuscripcionComponent)
  bajaSuscripcionComponent?: BajaSuscripcionComponent;

  // Servicios
  private userService = inject(UserService);
  private authService = inject(AuthService);
  private toastService = inject(ToastrService);
  private store = inject(Store<AppState>);
  private suscripcionManagementService = inject(SuscripcionManagementService);
  private confirmationService = inject(ConfirmationService);
  viewportService = inject(ViewportService);
  private router = inject(Router);
  private examenesService = inject(ExamenesService);
  private appConfigService = inject(AppConfigService);
  private madridTutoriasService = inject(MadridTutoriasService);
  private autoasignacionService = inject(AutoasignacionService);
  private cursosAlumnoService = inject(CursosAlumnoService);

  cursos: AccesoConCurso[] = [];
  cursosCargando = true;
  cursosError = false;
  tipoAccesoSeleccionado: 'simulacros' | 'cursos' = 'cursos';

  get simulacros(): Consumible[] {
    return this.getConsumiblesActivos().filter(
      (consumible) =>
        consumible.tipo === 'SIMULACRO' || consumible.tipo === 'EXAMEN',
    );
  }

  get tipoAccesoVisible(): 'simulacros' | 'cursos' {
    if (this.tipoAccesoSeleccionado === 'cursos' && this.cursos.length > 0)
      return 'cursos';
    if (
      this.tipoAccesoSeleccionado === 'simulacros' &&
      this.simulacros.length > 0
    )
      return 'simulacros';
    return this.cursos.length > 0 ? 'cursos' : 'simulacros';
  }

  configuracionPlanificacion: ConfiguracionPlanificacion | null = null;
  configuracionPlanificacionCargando = true;
  configuracionPlanificacionError = false;

  madridTutoriaBalance: MadridTutoriaBalance | null = null;
  madridTutoriaBalanceLoading = false;

  /** Fase 3 bridge física: la tarjeta de marcas personales solo se muestra
   * cuando el módulo PLANIFICACION_FISICA está habilitado. Fail-open
   * (`!== false`) para no ocultar nada a SUPERADMIN ni durante el arranque. */
  planificacionFisicaHabilitada = computed(
    () =>
      this.appConfigService.estadoModulos()[ModuloApp.PLANIFICACION_FISICA] !==
      false,
  );

  /** Fuera de las rutas gateadas el acceso al test debe ser fail-closed. */
  planificacionAutoasignacionHabilitada = computed(
    () =>
      this.appConfigService.estadoModulos()[
        ModuloApp.PLANIFICACION_AUTOASIGNACION
      ] === true,
  );

  /** El Simulador de nota es opcional por tenant y falla cerrado si falta el flag. */
  simuladorNotaHabilitado = computed(
    () =>
      this.appConfigService.estadoModulos()[ModuloApp.SIMULADOR_NOTA] === true,
  );

  oposiciones = oposiciones;

  // URLs de WordPress desde environment
  tiendaUrl = environment.wooCommerceUrl;
  wordpressUrl = environment.wordpressUrl;

  // Propiedades del store
  user$ = this.store.select(selectCurrentUser);
  isLoading$ = this.store.select(selectUserLoading);
  error$ = this.store.select(selectUserError);

  // Propiedades locales
  user: Usuario | null = null;
  isSaving = false;
  errors: string[] = [];
  tutores$: Observable<Usuario[]> = this.userService.getAllTutores$();

  // Control del onboarding
  showOnboardingModal = false;
  firstTimeShowingOnboardingModal = false;
  onboardingData: OnboardingData = {};
  public Rol = Rol;

  /** True si el usuario logueado es ADMIN o SUPERADMIN (admin o superior).
   * Los paneles de alumno (suscripciones, accesos, planificaciones) se ocultan
   * para estos roles; antes el check era `!== 'ADMIN'` y SUPERADMIN caía en el
   * lado alumno. */
  get esAdminOSuperior(): boolean {
    return esAdminOSuperior(this.user?.rol);
  }

  get esSuperadmin(): boolean {
    return esSuperadmin(this.user?.rol);
  }

  /** Etiqueta del rol para el badge ("Superadministrador" / "Administrador" / "Alumno"). */
  get etiquetaRol(): string {
    return etiquetaRol(this.user?.rol);
  }

  // Control de dialogs de suscripción
  showCambioSuscripcionDialog = false; // Solo para vincular cuenta (usuarios "en negro")
  showBajaSuscripcionDialog = false;
  showVerificacionPasswordDialog = false;
  showCambioOposicionDialog = false;
  suscripcionParaCambio: Suscripcion | null = null;

  // Dialogs nuevos para usuarios WooCommerce
  showCambioPlanDialog = false;
  suscripcionGestionWC: Suscripcion | null = null; // Suscripción activa en gestión WC

  // Dialog "Añadir más planes" (alta in-app en una oposición no contratada, COF Redsys)
  showAnadirPlanDialog = false;

  // Dialog guía previo al cambio de tarjeta de pago (abre WP vía SSO)
  showGuiaCambioTarjetaDialog = false;

  mostrarDialogFacturas = false;

  // Control de subdialogs para baja
  showConfirmacionBaja = false;
  showFueraDePlazoBaja = false;

  // Estados de procesamiento
  procesandoBaja = false;
  procesandoVinculacion = false;
  passwordVerificacion = '';

  // Datos temporales para confirmación
  datosConfirmacionBaja: any = null;
  validacionPlazo: any = null;
  cancelacionProgramadaActiva = false;

  // Control del banner informativo
  mostrarBannerCancelacion = true;
  private readonly BANNER_CANCELACION_KEY = 'banner_cancelacion_oculto';

  // Enums para los templates
  SuscripcionTipo = SuscripcionTipo;
  Oposicion = Oposicion;

  // Subscription para limpiar
  private routerSubscription?: any;

  constructor() {}

  ngOnInit(): void {
    // Cargar preferencia del banner desde localStorage
    const bannerOculto = localStorage.getItem(this.BANNER_CANCELACION_KEY);
    this.mostrarBannerCancelacion = bannerOculto !== 'true';

    // Cargar usuario desde el store
    this.store.dispatch(UserActions.loadUser());

    // Suscribirse al usuario del store
    firstValueFrom(this.user$.pipe(filter((user) => user !== null))).then(
      (user) => {
        this.user = cloneDeep(user);
        this.loadOnboardingData();
        this.loadMadridTutoriaBalance();
        if (user.rol === Rol.ALUMNO) {
          this.cargarCursos();
          void this.cargarConfiguracionPlanificacion();
          void this.cargarPlanificacionesPerfil(user.id);
        }

        // Verificar si es primer acceso y abrir modal automáticamente
        this.checkFirstTimeAccess();
      },
    );

    // Suscribirse a cambios del usuario para refrescar cuando vuelve de usar un consumible
    this.user$.pipe(filter((user) => user !== null)).subscribe((user) => {
      this.user = cloneDeep(user);
    });

    // Escuchar eventos de navegación para recargar cuando vuelve al perfil
    this.routerSubscription = this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd && event.url.includes('/profile')) {
        // Recargar usuario cuando vuelve al perfil
        this.store.dispatch(UserActions.loadUser());
      }
    });

    // Manejar errores
    this.error$.subscribe((error) => {
      if (error) {
        this.errors.push('Error al cargar el perfil: ' + error);
        this.toastService.error('Error al cargar el perfil');
      }
    });
  }

  ngOnDestroy(): void {
    // Limpiar suscripción
    if (this.routerSubscription) {
      this.routerSubscription.unsubscribe();
    }
  }

  cargarCursos(): void {
    if (!this.appConfigService.isModuloHabilitado(ModuloApp.CURSOS)) {
      this.cursosCargando = false;
      return;
    }
    this.cursosCargando = true;
    this.cursosError = false;
    this.cursosAlumnoService.listMisCursos().subscribe({
      next: (cursos) => {
        this.cursos = cursos;
        this.cursosCargando = false;
      },
      error: () => {
        this.cursosError = true;
        this.cursosCargando = false;
      },
    });
  }

  private loadMadridTutoriaBalance(): void {
    if (this.user?.rol !== Rol.ALUMNO) return;
    const tieneMadrid = this.user?.suscripciones?.some(
      (suscripcion) =>
        suscripcion.oposicion === Oposicion.MADRID &&
        (suscripcion.status === SuscripcionStatus.ACTIVE ||
          suscripcion.status === SuscripcionStatus.PENDING_CANCEL),
    );
    if (!tieneMadrid) return;

    this.madridTutoriaBalanceLoading = true;
    this.madridTutoriasService.getCreditBalance().subscribe({
      next: (balance) => {
        this.madridTutoriaBalance = balance;
        this.madridTutoriaBalanceLoading = false;
      },
      error: () => {
        // El saldo es informativo; no bloquea el perfil si el endpoint está
        // temporalmente indisponible.
        this.madridTutoriaBalanceLoading = false;
      },
    });
  }

  private async cargarConfiguracionPlanificacion(): Promise<void> {
    this.configuracionPlanificacionCargando = true;
    this.configuracionPlanificacionError = false;
    try {
      this.configuracionPlanificacion = await firstValueFrom(
        this.autoasignacionService.getConfiguracion$(),
      );
    } catch {
      // La ficha personal sigue disponible si el módulo está deshabilitado.
      this.configuracionPlanificacion = null;
      this.configuracionPlanificacionError = true;
    } finally {
      this.configuracionPlanificacionCargando = false;
    }
  }

  async saveProfile(): Promise<void> {
    if (!this.user || this.guardandoPerfil) return;
    this.perfilEdicion = cloneDeep(this.user);
    await this.guardarEdicionPerfil();
  }

  private getPrimarySuscripcion() {
    if (!this.user?.suscripciones?.length) return null;
    return (
      this.user.suscripciones.find((s) => esSuscripcionVigente(s)) ||
      this.user.suscripciones[0]
    );
  }

  getSubscriptionEndDate(): string {
    const suscripcion = this.getPrimarySuscripcion();
    if (!suscripcion?.fechaFin) return 'No disponible';

    const endDate = new Date(suscripcion.fechaFin);
    return endDate.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  getRemainingDays(): number {
    const suscripcion = this.getPrimarySuscripcion();
    if (!suscripcion?.fechaFin) return 0;

    const endDate = new Date(suscripcion.fechaFin);
    const today = new Date();
    const diffTime = endDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    return diffDays > 0 ? diffDays : 0;
  }

  getSubscriptionStatusClass(): string {
    const suscripcion = this.getPrimarySuscripcion();
    if (!suscripcion) return 'subscription-status-inactive';

    const remainingDays = this.getRemainingDays();
    if (remainingDays <= 0) return 'subscription-status-expired';
    if (remainingDays <= 7) return 'subscription-status-warning';
    return 'subscription-status-active';
  }

  private loadOnboardingData() {
    if (!this.user) return;

    // Mapear datos del usuario a formato de onboarding
    this.onboardingData = {
      dni: this.user.dni,
      fechaNacimiento: this.user.fechaNacimiento
        ? new Date(this.user.fechaNacimiento)
        : undefined,
      nombreEmpresa: this.user.nombreEmpresa,
      paisRegion: this.user.paisRegion,
      direccionCalle: this.user.direccionCalle,
      codigoPostal: this.user.codigoPostal,
      poblacion: this.user.poblacion,
      provincia: this.user.provincia,
      telefono: this.user.telefono,
      municipioResidencia: this.user.municipioResidencia,
      estudiosPrevaios: this.user.estudiosPrevaios,
      actualTrabajoOcupacion: this.user.actualTrabajoOcupacion,
      hobbies: this.user.hobbies,
      descripcionSemana: this.user.descripcionSemana,
      horasEstudioDiaSemana: this.user.horasEstudioDiaSemana,
      horasEntrenoDiaSemana: this.user.horasEntrenoDiaSemana,
      organizacionEstudioEntreno: this.user.organizacionEstudioEntreno,
      temaPersonal: this.user.temaPersonal,
      oposicionesHechasResultados: this.user.oposicionesHechasResultados,
      pruebasFisicas: this.user.pruebasFisicas,
      tecnicasEstudioUtilizadas: this.user.tecnicasEstudioUtilizadas,
      objetivosSeisMeses: this.user.objetivosSeisMeses,
      objetivosUnAno: this.user.objetivosUnAno,
      experienciaAcademias: this.user.experienciaAcademias,
      queValorasAcademia: this.user.queValorasAcademia,
      queMenosGustaAcademias: this.user.queMenosGustaAcademias,
      queEsperasAcademia: this.user.queEsperasAcademia,
      trabajasActualmente: this.user.trabajasActualmente,
      agotamientoFisicoMental: this.user.agotamientoFisicoMental,
      tiempoDedicableEstudio: this.user.tiempoDedicableEstudio,
      diasSemanaDisponibles: this.user.diasSemanaDisponibles,
      otraInformacionLaboral: this.user.otraInformacionLaboral,
      comentariosAdicionales: this.user.comentariosAdicionales,
    };
  }

  openOnboardingModal() {
    this.showOnboardingModal = true;
  }

  async onOnboardingUpdated(data: OnboardingData) {
    const datosPersistibles = { ...data };
    delete datosPersistibles.tipoOposicion;
    delete datosPersistibles.nivelOposicion;
    delete datosPersistibles.tipoDePlanificacionDuracionDeseada;
    try {
      await firstValueFrom(
        this.userService.updateOnboardingData$(datosPersistibles),
      );
      this.toastService.success('Información actualizada correctamente');
      this.showOnboardingModal = false;

      this.onboardingData = { ...data };

      // Recargar usuario
      this.store.dispatch(UserActions.loadUser());
    } catch (error) {
      console.error('Error al actualizar onboarding:', error);
      this.toastService.error('Error al actualizar la información');
    }
  }

  gestionarPlanificacion() {
    this.irAPlanificacion();
  }
  irAPlanificacion(): void {
    void this.router.navigate(['/app/planificacion/configuracion-alumno']);
  }

  isOnboardingComplete(): boolean {
    if (!this.user) return false;
    return (
      this.user.onboardingCompletado ||
      this.getOnboardingCompletionPercentage() >= 80
    );
  }

  getOnboardingCompletionPercentage(): number {
    const data = this.onboardingData;
    const fields = Object.entries(data)
      .filter(
        ([key]) =>
          ![
            'tipoOposicion',
            'nivelOposicion',
            'tipoDePlanificacionDuracionDeseada',
          ].includes(key),
      )
      .map(([, value]) => value);
    if (!fields.length) return 0;
    const filledFields = fields.filter(
      (value) =>
        value !== null &&
        value !== '' &&
        value !== false &&
        value !== undefined &&
        !this.isEmptyArray(value),
    ).length;
    return Math.round((filledFields / fields.length) * 100);
  }

  private isEmptyArray(value: any): boolean {
    return Array.isArray(value) && value.length === 0;
  }

  isFormPartiallyFilled(): boolean {
    return this.getOnboardingCompletionPercentage() > 0;
  }

  /**
   * Verifica si es el primer acceso y si debe mostrar el modal de onboarding.
   *
   * IMPORTANTE: Los usuarios de WordPress se auto-registran sin datos de onboarding,
   * por lo que este modal es crucial para que completen su perfil.
   */
  private checkFirstTimeAccess(): void {
    if (!this.user) return;
    if (esAdminOSuperior(this.user.rol)) return;

    const storageKey = `onboarding_shown_${this.user.id}`;
    const hasSeenOnboarding = localStorage.getItem(storageKey);
    const onboardingComplete = this.isOnboardingComplete();

    // La ficha incompleta sigue visible en Perfil, pero el diálogo no debe
    // interrumpir cada visita después de que el alumno lo haya cerrado.
    const shouldShowModal = !hasSeenOnboarding && !onboardingComplete;

    if (shouldShowModal) {
      setTimeout(() => {
        this.firstTimeShowingOnboardingModal = !hasSeenOnboarding;
        this.showOnboardingModal = true;
      }, 1500);
      // Marcar que ya ha visto el modal de onboarding
      localStorage.setItem(storageKey, 'true');
    }
  }

  navegarACambioSuscripcion(): void {
    // Si el usuario está vinculado a WordPress, redirigir a la tienda
    if (this.isLinkedToWordPress()) {
      this.abrirTiendaWordPress();
      return;
    }

    // Si no está vinculado, mostrar el dialog para vincular cuenta
    this.showCambioSuscripcionDialog = true;
  }

  navegarABajaSuscripcion(): void {
    this.showBajaSuscripcionDialog = true;
  }

  cerrarDialogCambioSuscripcion(): void {
    this.showCambioSuscripcionDialog = false;
    // Recargar usuario por si cambió algo
    this.store.dispatch(UserActions.loadUser());
  }

  cerrarDialogBajaSuscripcion(): void {
    this.showBajaSuscripcionDialog = false;
    this.showConfirmacionBaja = false;
    this.showFueraDePlazoBaja = false;
    this.datosConfirmacionBaja = null;
    this.validacionPlazo = null;
    this.procesandoBaja = false;
    this.suscripcionGestionWC = null;
    this.store.dispatch(UserActions.loadUser());
  }

  onSolicitarVinculacionDesdeDialog(): void {
    // Cerrar el dialog actual
    this.showCambioSuscripcionDialog = false;
    // Iniciar proceso de vinculación
    this.linkToWordPress();
  }

  confirmarBajaDesdePadre(): void {
    if (!this.datosConfirmacionBaja?.motivos) return;

    this.procesandoBaja = true;

    this.suscripcionManagementService
      .solicitarBaja({
        motivos: this.datosConfirmacionBaja.motivos,
        comentarioAdicional: this.datosConfirmacionBaja.comentario || undefined,
        suscripcionId: this.datosConfirmacionBaja.suscripcionId,
        forzarCancelacionProgramada: false,
      })
      .subscribe({
        next: (response) => {
          this.procesandoBaja = false;
          this.showConfirmacionBaja = false;

          if (response.cancelacionProgramada) {
            this.toastService.warning(
              response.mensaje,
              'Cancelación programada',
              { timeOut: 8000 },
            );
          } else {
            this.toastService.success(
              response.mensaje || 'Baja de suscripción procesada correctamente',
            );
          }

          this.cerrarDialogBajaSuscripcion();
          // Recargar usuario
          this.store.dispatch(UserActions.loadUser());
        },
        error: (error) => {
          this.procesandoBaja = false;
          this.toastService.error(
            error.error?.message || 'No se pudo procesar la solicitud de baja',
          );
        },
      });
  }

  // Eventos de baja de suscripción
  onSolicitarConfirmacionBaja(datos: any): void {
    this.datosConfirmacionBaja = datos;
    this.showConfirmacionBaja = true;
  }

  onFueraDePlazoBaja(validacion: any): void {
    this.validacionPlazo = validacion;
    this.showFueraDePlazoBaja = true;
  }

  cerrarFueraDePlazoBaja(): void {
    this.showFueraDePlazoBaja = false;
    this.validacionPlazo = null;
    this.cerrarDialogBajaSuscripcion();
  }

  cerrarBannerCancelacion(): void {
    this.mostrarBannerCancelacion = false;
    localStorage.setItem(this.BANNER_CANCELACION_KEY, 'true');
  }

  confirmarCancelacionProgramada(): void {
    this.procesandoBaja = true;
    this.showFueraDePlazoBaja = false;

    this.suscripcionManagementService
      .solicitarBaja({
        motivos: this.datosConfirmacionBaja.motivos ?? [MotivoBaja.OTROS],
        comentarioAdicional: this.datosConfirmacionBaja.comentario || undefined,
        suscripcionId: this.datosConfirmacionBaja.suscripcionId,
        forzarCancelacionProgramada: true,
      })
      .subscribe({
        next: (response) => {
          this.procesandoBaja = false;
          this.toastService.warning(
            response.mensaje,
            'Cancelación programada',
            { timeOut: 10000 },
          );
          this.cerrarDialogBajaSuscripcion();
          // Recargar usuario
          this.store.dispatch(UserActions.loadUser());
        },
        error: (error) => {
          this.procesandoBaja = false;
          this.toastService.error(
            error.error?.message || 'No se pudo procesar la solicitud de baja',
          );
        },
      });
  }

  cancelarCancelacionProgramada(suscripcionId?: number): void {
    this.confirmationService.confirm({
      header: 'Cancelar baja programada',
      message:
        '¿Estás seguro de que deseas cancelar la baja programada?<br><br>' +
        'Tu suscripción continuará activa y se renovará normalmente.',
      icon: 'pi pi-question-circle',
      acceptLabel: 'Sí, cancelar baja',
      rejectLabel: 'No',
      acceptButtonStyleClass: 'p-button-success',
      accept: () => {
        this.suscripcionManagementService
          .cancelarCancelacionProgramada(suscripcionId)
          .subscribe({
            next: (response) => {
              this.toastService.success(response.mensaje);
              // Recargar usuario
              this.store.dispatch(UserActions.loadUser());
            },
            error: (error) => {
              this.toastService.error(
                error.error?.message ||
                  'No se pudo cancelar la baja programada',
              );
            },
          });
      },
    });
  }

  isLinkedToWordPress(): boolean {
    return !!this.user?.woocommerceCustomerId;
  }

  hasActiveWooCommerceSubscription(): boolean {
    try {
      // Verificar si tiene suscripción activa de WooCommerce
      // Una suscripción es activa si tiene status ACTIVE y está vinculado a WordPress
      if (!this.user?.woocommerceCustomerId) {
        return false;
      }

      // Si no tiene suscripciones en absoluto, retornar false
      if (!this.user?.suscripciones?.length) {
        return false;
      }

      // Buscar cualquier suscripción activa
      const activeSubscription = this.user.suscripciones.find((s) =>
        esSuscripcionVigente(s),
      );
      if (!activeSubscription) {
        return false;
      }

      // Verificar también que no haya expirado por fechaFin
      if (activeSubscription.fechaFin) {
        try {
          const endDate = new Date(activeSubscription.fechaFin);
          const today = new Date();
          // Asegurarse de que la fecha es válida
          if (isNaN(endDate.getTime())) {
            console.warn(
              'Fecha de fin de suscripción inválida:',
              activeSubscription.fechaFin,
            );
            return true; // Si la fecha es inválida, asumir que está activa
          }
          return endDate > today;
        } catch (dateError) {
          console.error('Error al validar fecha de fin:', dateError);
          // En caso de error, asumir que está activa para no bloquear al usuario
          return true;
        }
      }
      return true;
    } catch (error) {
      console.error('Error al verificar suscripción activa:', error);
      // En caso de error, retornar false para mostrar opciones de contratación
      return false;
    }
  }

  getSubscriptionButtonLabel(): string {
    if (!this.isLinkedToWordPress()) {
      return 'Vincular con WordPress';
    }

    if (!this.hasActiveWooCommerceSubscription()) {
      return 'Obtener plan';
    }

    return 'Cambiar plan';
  }

  getSubscriptionButtonIcon(): string {
    if (!this.isLinkedToWordPress()) {
      return 'pi pi-link';
    }

    if (!this.hasActiveWooCommerceSubscription()) {
      return 'pi pi-shopping-cart';
    }

    return 'pi pi-sync';
  }

  handleSubscriptionAction(): void {
    try {
      if (!this.isLinkedToWordPress()) {
        this.linkToWordPress();
        return;
      }

      // Si está vinculado, redirigir a la tienda de WordPress
      this.abrirTiendaWordPress();
    } catch (error) {
      console.error('Error en handleSubscriptionAction:', error);
      this.toastService.error(
        'Ocurrió un error al procesar la acción. Por favor, intenta de nuevo o contacta con soporte.',
      );
    }
  }

  canUnsubscribe(): boolean {
    return (
      this.isLinkedToWordPress() && this.hasActiveWooCommerceSubscription()
    );
  }

  hasActiveSubscription(): boolean {
    // Verificar si tiene suscripción activa (tanto WooCommerce como "por negro")
    if (!this.user?.suscripciones?.length) {
      return false;
    }

    // Verificar si alguna está activa
    return this.user.suscripciones.some((s) => esSuscripcionVigente(s));
  }

  getMotivoLabel(motivo: MotivoBaja): string {
    const motivosMap: { [key: string]: string } = {
      [MotivoBaja.APROBADO]: '🧑‍🚒 Ya he aprobado la oposición',
      [MotivoBaja.CAMBIO_ACADEMIA]: '🔄 He decidido cambiar de academia',
      [MotivoBaja.PREPARACION_PROPIA]: '💪 Voy a prepararlo por mi cuenta',
      [MotivoBaja.TRATO_NO_COMODO]:
        '🤝 No me he sentido cómodo/a con el trato recibido',
      [MotivoBaja.MATERIAL_INADECUADO]:
        '📚 El material no me ha resultado suficiente o adecuado',
      [MotivoBaja.FALTA_TIEMPO]: '🕒 No dispongo del tiempo necesario',
      [MotivoBaja.MOTIVOS_ECONOMICOS]: '💰 Motivos económicos o personales',
      [MotivoBaja.OTROS]: '❓ Otros motivos',
    };
    return motivosMap[motivo] || motivo;
  }

  linkToWordPress(skipConfirmation: boolean = false): void {
    // Si tiene suscripciones locales y no se saltó la confirmación, mostrar advertencia
    if (this.user?.suscripciones?.length && !skipConfirmation) {
      const ref = this.confirmationService.confirm({
        header: '⚠️ Vincular cuenta con WordPress',
        message:
          '<strong>ATENCIÓN: Al vincular tu cuenta con WordPress:</strong><br><br>' +
          '• Tus suscripciones actuales en la plataforma serán <strong>CANCELADAS</strong><br>' +
          '• Deberás contratar un nuevo plan a través de WooCommerce<br>' +
          '• Tus datos y progreso se mantendrán intactos<br><br>' +
          '¿Estás seguro de que deseas continuar?',
        acceptLabel: 'Sí, continuar',
        rejectLabel: 'Cancelar',
        rejectButtonStyleClass: 'p-button-outlined',
        acceptButtonStyleClass: 'p-button-warning',
        accept: () => {
          setTimeout(() => {
            this.mostrarDialogoVerificacionPassword();
          }, 500);
        },
      });
      return;
    }

    // Si no tiene suscripciones, ir directo al diálogo de verificación
    this.mostrarDialogoVerificacionPassword();
  }

  private mostrarDialogoVerificacionPassword(): void {
    this.passwordVerificacion = '';
    this.showVerificacionPasswordDialog = true;
  }

  cerrarDialogoVerificacionPassword(): void {
    this.showVerificacionPasswordDialog = false;
    this.passwordVerificacion = '';
    this.procesandoVinculacion = false;
  }

  confirmarVinculacionConPassword(): void {
    if (!this.passwordVerificacion || this.passwordVerificacion.length < 6) {
      this.toastService.error(
        'Por favor, ingresa una contraseña válida (mínimo 6 caracteres)',
      );
      return;
    }

    this.vincularConWordPress(this.passwordVerificacion);
  }

  private vincularConWordPress(password: string): void {
    this.procesandoVinculacion = true;
    this.toastService.info('Verificando y vinculando tu cuenta...');

    this.suscripcionManagementService.linkToWordPress(password).subscribe({
      next: async (response) => {
        this.procesandoVinculacion = false;

        if (response.success) {
          this.toastService.success(
            response.message || 'Cuenta vinculada exitosamente.',
          );

          // Cerrar el diálogo
          this.cerrarDialogoVerificacionPassword();

          // Recargar datos del usuario desde el store
          this.store.dispatch(UserActions.loadUser());

          // Esperar a que el store se actualice con timeout
          try {
            const updatedUser = await firstValueFrom(
              this.user$.pipe(
                filter((user) => user !== null && !!user.woocommerceCustomerId),
                // Timeout de 10 segundos
                timeout(10000),
              ),
            );
            this.user = cloneDeep(updatedUser);

            // Si no tiene suscripción WP, abrir modal de gestión automáticamente
            if (!this.hasActiveWooCommerceSubscription()) {
              setTimeout(() => {
                this.showCambioSuscripcionDialog = true;
              }, 500);
            }
          } catch (timeoutError) {
            console.error(
              'Timeout esperando actualización del usuario:',
              timeoutError,
            );
            // Recargar manualmente el usuario como fallback
            this.store.dispatch(UserActions.loadUser());
            this.toastService.warning(
              'La vinculación fue exitosa, pero hay un retraso en la actualización. ' +
                'Por favor, recarga la página o contacta con soporte si el problema persiste.',
            );
            // Intentar abrir el modal de todas formas
            setTimeout(() => {
              this.showCambioSuscripcionDialog = true;
            }, 1000);
          }
        } else {
          this.toastService.warning(
            response.message ||
              'No se pudo completar la vinculación. Por favor, intenta de nuevo.',
          );
        }
      },
      error: (error) => {
        this.procesandoVinculacion = false;
        console.error('Error al vincular con WordPress:', error);

        // Mensajes de error más específicos
        let errorMessage = 'No se pudo vincular la cuenta. ';

        if (error.error?.message) {
          errorMessage = error.error.message;
        } else if (error.status === 401) {
          errorMessage =
            'Contraseña incorrecta. Por favor, verifica tu contraseña e intenta de nuevo.';
        } else if (error.status === 0) {
          errorMessage +=
            'Parece que hay un problema de conexión. Verifica tu internet e intenta de nuevo.';
        } else if (error.status === 404) {
          errorMessage +=
            'El servicio no está disponible. Por favor, contacta con soporte.';
        } else if (error.status >= 500) {
          errorMessage +=
            'Hay un problema en el servidor. Por favor, intenta más tarde o contacta con soporte.';
        } else {
          errorMessage +=
            'Por favor, contacta con soporte si el problema persiste.';
        }

        this.toastService.error(errorMessage);
      },
    });
  }

  /**
   * Abre el diálogo-guía que explica al alumno los pasos para cambiar su
   * tarjeta antes de mandarlo (vía SSO) a su cuenta de WordPress/WooCommerce.
   */
  abrirGuiaCambioTarjeta(): void {
    this.showGuiaCambioTarjetaDialog = true;
  }

  cerrarGuiaCambioTarjeta(): void {
    this.showGuiaCambioTarjetaDialog = false;
  }

  /**
   * Confirmación del diálogo-guía: cierra el modal y lanza el flujo real de
   * cambio de tarjeta. Se llama desde el (click) de "Continuar" para que el
   * window.open salga de un gesto de usuario (evita el bloqueo de popups).
   */
  continuarCambioTarjeta(): void {
    this.showGuiaCambioTarjetaDialog = false;
    this.abrirCambioTarjeta();
  }

  /**
   * Cambio de tarjeta de pago: solicita al Server una URL SSO magic-link y la
   * abre en nueva pestaña. El alumno aterriza en WP ya logueado y puede usar
   * el botón nativo "Cambiar forma de pago" (Redsys/WC), sin que tengamos que
   * gestionar nosotros la captura de tarjeta ni el nonce WC.
   *
   * Patrón anti-popup-blocker: abrimos la ventana de forma síncrona (antes de
   * la llamada async) y actualizamos su location cuando llega la URL del servidor.
   * Si el navegador ya bloqueó la ventana o el servidor devuelve error, se
   * abre la URL plana de WP como fallback (comportamiento previo).
   *
   * Money-safe: la captura de tarjeta/3DS la gestiona WC/Redsys, no nuestro código.
   */
  async abrirCambioTarjeta(): Promise<void> {
    // Abrir la ventana de forma SÍNCRONA para evitar que el navegador bloquee
    // el popup (los navegadores solo permiten window.open en respuesta a un
    // gesto directo del usuario; una apertura tras await sería bloqueada).
    //
    // IMPORTANTE: NO pasar la flag 'noopener' aquí. Con 'noopener' el navegador
    // devuelve null (por spec), así que perdemos la referencia a la pestaña y
    // nunca podemos hacer `ventana.location.href = res.url` → la pestaña se
    // queda en about:blank en blanco (bug reportado en prod 2026-06-22: el
    // alumno veía una pantalla en blanco en ordenador, móvil y tablet).
    // Para mantener la protección anti reverse-tabnabbing anulamos opener a
    // mano conservando la referencia.
    const ventana = window.open('', '_blank');
    if (ventana) {
      ventana.opener = null;
    }

    try {
      const res = await firstValueFrom(
        this.authService.getWpSsoUrl$('subscriptions'),
      );
      // Guard anti open-redirect: la URL SSO la firma el backend, pero la
      // validamos defensivamente (es un flujo de pago) — solo navegamos si su
      // origen es nuestro WordPress. Si no es de confianza, degradamos a la URL
      // plana de WP en vez de mandar al alumno a un destino arbitrario.
      const destino = this.esUrlWpConfiable(res?.url)
        ? res.url
        : this.wordpressUrl + '/mi-cuenta/subscriptions/';
      if (ventana && !ventana.closed) {
        ventana.location.href = destino;
      } else {
        // La ventana fue bloqueada; abrimos con la URL ya resuelta.
        window.open(destino, '_blank', 'noopener');
      }
    } catch {
      // Fallback: si el SSO falla, abrimos la URL plana de WP (comportamiento
      // previo al SSO; el alumno tendrá que hacer login manual en WP).
      const fallbackUrl = this.wordpressUrl + '/mi-cuenta/subscriptions/';
      if (ventana && !ventana.closed) {
        ventana.location.href = fallbackUrl;
      } else {
        window.open(fallbackUrl, '_blank', 'noopener');
      }
    }
  }

  /**
   * True si `url` apunta a nuestro WordPress (mismo origen que `wordpressUrl`).
   * Defensa anti open-redirect del flujo de cambio de tarjeta: aunque la URL la
   * firma el backend, validar el origen evita que un fallo/compromiso del Server
   * mande al alumno (en un flujo money) a un destino de phishing.
   */
  private esUrlWpConfiable(url: string | null | undefined): boolean {
    if (!url) return false;
    try {
      return new URL(url).origin === new URL(this.wordpressUrl).origin;
    } catch {
      return false;
    }
  }

  getSubscriptionMenuItems(suscripcion: Suscripcion) {
    if (this.isLinkedToWordPress()) {
      const menuItems: any[] = [];

      if ((suscripcion as any).isGeneric && esSuscripcionVigente(suscripcion)) {
        menuItems.push({
          label: 'Cambiar oposición',
          icon: 'pi pi-sync',
          command: () => this.abrirDialogCambioOposicion(suscripcion),
        });
      }

      if (esSuscripcionVigente(suscripcion)) {
        menuItems.push({
          label: 'Cambiar plan',
          icon: 'pi pi-refresh',
          command: () => this.abrirCambioPlanWC(suscripcion),
        });
        menuItems.push({
          label: 'Cambiar tarjeta de pago',
          icon: 'pi pi-credit-card',
          command: () => this.abrirGuiaCambioTarjeta(),
        });
        // "Aplicar descuento" retirado del menú (Spec A 2026-06-02). El componente
        // y los endpoints se conservan en el código por si vuelve.
        if (!(suscripcion as any).cancelacionProgramada) {
          menuItems.push({
            label: 'Dar de baja',
            icon: 'pi pi-sign-out',
            command: () => this.cancelarSuscripcionIndividual(suscripcion),
          });
        } else {
          menuItems.push({
            label: 'Cancelar baja programada',
            icon: 'pi pi-undo',
            command: () => this.cancelarCancelacionProgramada(suscripcion.id),
          });
        }
      }

      return menuItems;
    }

    // Usuarios "en negro"
    const menuItems: any[] = [];

    if ((suscripcion as any).cancelacionProgramada) {
      menuItems.push({
        label: 'Cancelar baja programada',
        icon: 'pi pi-undo',
        command: () => this.cancelarCancelacionProgramada(suscripcion.id),
      });
    } else if (esSuscripcionVigente(suscripcion)) {
      menuItems.push({
        label: 'Dar de baja',
        icon: 'pi pi-sign-out',
        command: () => this.cancelarSuscripcionIndividual(suscripcion),
      });
    }

    return menuItems;
  }

  abrirCambioPlanWC(suscripcion: Suscripcion): void {
    this.suscripcionGestionWC = suscripcion;
    this.showCambioPlanDialog = true;
  }

  cerrarCambioPlanDialog(): void {
    this.showCambioPlanDialog = false;
    this.suscripcionGestionWC = null;
    this.store.dispatch(UserActions.loadUser());
  }

  // ── Diálogo "Añadir más planes" (alta in-app COF) ──────────────────
  abrirAnadirPlanDialog(): void {
    this.showAnadirPlanDialog = true;
  }

  cerrarAnadirPlanDialog(): void {
    this.showAnadirPlanDialog = false;
    this.store.dispatch(UserActions.loadUser());
  }

  /** Oposiciones en las que el alumno ya tiene una suscripción activa (ACTIVE/PENDING_CANCEL). */
  get oposicionesContratadas(): Oposicion[] {
    const subs = this.user?.suscripciones ?? [];
    return [
      ...new Set(
        subs
          .filter(
            (s) =>
              esSuscripcionVigente(s) &&
              s.oposicion !== Oposicion.GENERAL &&
              (!s.fechaFin || new Date(s.fechaFin).getTime() > Date.now()),
          )
          .map((s) => s.oposicion),
      ),
    ];
  }

  /**
   * Suscripciones que se muestran en el listado del perfil: solo las "vivas"
   * (ACTIVE + PENDING_CANCEL = cancelación programada). Las CANCELLED/EXPIRED
   * se ocultan porque ya no dan acceso y solo ensucian la vista.
   */
  get suscripcionesVisibles(): Suscripcion[] {
    return (this.user?.suscripciones ?? []).filter(
      (s) => esSuscripcionVigente(s) && s.oposicion !== Oposicion.GENERAL,
    );
  }

  // Abrir tienda de WordPress
  abrirTiendaWordPress(): void {
    window.open(environment.wooCommerceUrl, '_blank');
  }

  cancelarSuscripcionIndividual(suscripcion: Suscripcion): void {
    this.suscripcionGestionWC = suscripcion;
    this.datosConfirmacionBaja = {
      suscripcionId: suscripcion.id,
      oposicion: suscripcion.oposicion,
    };
    this.showBajaSuscripcionDialog = true;
  }

  // Genera el tooltip con info de la suscripción
  getSubscriptionTooltip(suscripcion: Suscripcion): string {
    const nombre = getPlanificacionOposicionLabel(suscripcion.oposicion);
    const plan =
      suscripcion.tipo === 'BASIC'
        ? 'Básico'
        : suscripcion.tipo === 'ADVANCED'
          ? 'Avanzado'
          : 'Premium';

    let estado = '';
    if (
      suscripcion.status === SuscripcionStatus.PENDING_CANCEL ||
      (suscripcion.status === 'ACTIVE' &&
        (suscripcion as any).cancelacionProgramada)
    ) {
      const fecha =
        (suscripcion as any).cancelacionProgramada || suscripcion.fechaFin;
      estado = `📅 Baja programada (${fecha ? new Date(fecha).toLocaleDateString('es-ES') : ''})`;
    } else if (suscripcion.status === 'ACTIVE' && suscripcion.fechaFin) {
      estado = `⏳ Baja pendiente (${new Date(suscripcion.fechaFin).toLocaleDateString('es-ES')})`;
    } else if (esSuscripcionVigente(suscripcion)) {
      estado = '✅ Activo';
    } else {
      estado = '❌ Cancelado';
    }

    let tooltip = `${nombre}\n${plan}\n${estado}`;

    if (suscripcion.monthlyPrice) {
      tooltip += `\n💰 ${suscripcion.monthlyPrice}€/mes`;
    }

    return tooltip;
  }

  // ===== Métodos para consumibles =====

  /**
   * Obtiene consumibles activos (disponibles para usar)
   */
  getConsumiblesActivos(): Consumible[] {
    if (!this.user?.consumibles) return [];

    // Ordenar: ACTIVADO primero, luego USADO, luego EXPIRADO
    const orden = { ACTIVADO: 1, USADO: 2, EXPIRADO: 3, REVOCADO: 4 };

    return this.user.consumibles.slice().sort((a, b) => {
      const ordenA = orden[a.estado as keyof typeof orden] || 999;
      const ordenB = orden[b.estado as keyof typeof orden] || 999;
      return ordenA - ordenB;
    });
  }

  verCurso(acceso: AccesoConCurso): void {
    void this.router.navigate(['/app/cursos', acceso.curso.slug]);
  }

  /**
   * Obtiene el label legible del tipo de consumible
   */
  getTipoConsumibleLabel(tipo: string): string {
    const tipos: Record<string, string> = {
      SIMULACRO: 'Simulacro',
      EXAMEN: 'Examen',
      CURSO: 'Curso',
      OTRO: 'Otro',
    };
    return tipos[tipo] || tipo;
  }

  /**
   * Verifica si el consumible está expirado
   */
  isConsumibleExpirado(consumible: any): boolean {
    if (!consumible.expiraEn) return false;
    return new Date(consumible.expiraEn) < new Date();
  }

  /**
   * Obtiene los días restantes antes de que expire un consumible
   */
  getDiasRestantesConsumible(consumible: any): number {
    if (!consumible.expiraEn) return Infinity;
    const expira = new Date(consumible.expiraEn);
    const ahora = new Date();
    const diff = expira.getTime() - ahora.getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  public esConsumibleCampanaCpba(consumible: any): boolean {
    return esSkuCampanaCpba(consumible?.sku);
  }

  public getEtiquetaAccionConsumible(consumible: any): string {
    return this.esConsumibleCampanaCpba(consumible) ? 'Abrir' : 'Usar';
  }

  public getIconoAccionConsumible(consumible: any): string {
    return this.esConsumibleCampanaCpba(consumible)
      ? 'pi pi-arrow-right'
      : 'pi pi-play';
  }

  /**
   * Usa un consumible navegando al simulacro correspondiente
   * Busca el simulacro por SKU y redirige (el consumible se consumirá al iniciar el test)
   */
  async usarConsumible(consumible: any): Promise<void> {
    if (!consumible || !consumible.sku) {
      this.toastService.error('Consumible inválido');
      return;
    }

    try {
      if (
        this.esConsumibleCampanaCpba(consumible) &&
        consumible.estado === 'USADO' &&
        consumible.examen?.id
      ) {
        await this.router.navigate([
          '/simulacros/realizar-simulacro',
          consumible.examen.id,
        ]);
        return;
      }
      // Llamar al endpoint que busca el simulacro por SKU (sin consumir)
      const resultado = await firstValueFrom(
        this.examenesService.buscarSimulacroPorSku$(consumible.sku),
      );

      // Navegar a la página de realizar simulacro
      // El consumible se consumirá automáticamente cuando el usuario inicie el test
      await this.router.navigate([
        '/simulacros/realizar-simulacro',
        resultado.examen.id,
      ]);
    } catch (error: any) {
      console.error('Error al buscar simulacro:', error);

      // Mostrar mensaje de error específico del backend
      const errorMessage =
        error.error?.message ||
        error.message ||
        'Error al buscar el simulacro. Por favor, intenta de nuevo.';

      this.toastService.error(errorMessage);
    }
  }

  /**
   * Entrada al histórico de marcas personales de física (tarjeta "Mis marcas"
   * del perfil). La vista de destino resuelve ella misma el gate de tier
   * (píldora de upsell para BASIC), así que aquí no se filtra nada.
   */
  irAMarcas(): void {
    this.router.navigate(['/app/planificacion-fisica', 'marcas']);
  }

  irASimuladorNota(): void {
    void this.router.navigate(['/app/simulador-nota']);
  }

  /**
   * Navega a la pantalla de resultados de un simulacro usado
   */
  async verResultadosConsumible(consumible: any): Promise<void> {
    if (!consumible || !consumible.examen?.id) {
      this.toastService.error('No se puede acceder a los resultados');
      return;
    }

    try {
      // Buscar el test del usuario para este examen
      const resultados = await firstValueFrom(
        this.examenesService.getSimulacroResultados$(consumible.examen.id),
      );

      // Encontrar el testId del usuario
      let testId: number | null = null;

      // Primero intentar con ultimoIntento
      if (resultados.ultimoIntento && resultados.ultimoIntento.id) {
        testId = resultados.ultimoIntento.id;
      } else {
        // Si no hay ultimoIntento, buscar en los resultados
        const miResultado = resultados.resultados?.find(
          (r: any) => r.usuario?.esTuResultado,
        );
        if (miResultado && miResultado.testId) {
          testId = miResultado.testId;
        }
      }

      if (!testId) {
        this.toastService.error(
          'No se encontraron resultados para este simulacro. Asegúrate de haber completado el test.',
        );
        return;
      }

      // Navegar a resultados
      await this.router.navigate([
        '/simulacros/resultado',
        consumible.examen.id,
        testId,
      ]);
    } catch (error: any) {
      console.error('Error al acceder a resultados:', error);
      const errorMessage =
        error.error?.message || 'No se pudo acceder a los resultados';
      this.toastService.error(errorMessage);
    }
  }

  /**
   * Verifica si un consumible usado permite ver resultados (5 días desde uso o después de fecha solución)
   */
  puedeVerResultados(consumible: any): boolean {
    if (!consumible || consumible.estado !== 'USADO' || !consumible.usadoEn) {
      return false;
    }

    if (this.esConsumibleCampanaCpba(consumible)) {
      return Date.now() >= new Date(CPBA_CAMPANA_CIERRE_ISO).getTime();
    }

    const ahora = new Date();
    const fechaUso = new Date(consumible.usadoEn);
    const diasDesdeUso = Math.floor(
      (ahora.getTime() - fechaUso.getTime()) / (1000 * 60 * 60 * 24),
    );

    // Si han pasado menos de 5 días desde el uso, puede ver resultados
    if (diasDesdeUso < 5) {
      return true;
    }

    // Si tiene fecha de solución y ya pasó, puede ver resultados
    if (consumible.examen?.fechaSolucion) {
      const fechaSolucion = new Date(consumible.examen.fechaSolucion);
      return ahora >= fechaSolucion;
    }

    return false;
  }

  /**
   * Obtiene el mensaje de tooltip para consumibles usados
   */
  getMensajeAccesoResultados(consumible: any): string {
    if (!consumible || consumible.estado !== 'USADO' || !consumible.usadoEn) {
      return '';
    }

    if (this.esConsumibleCampanaCpba(consumible)) {
      const ahora = Date.now();
      if (ahora >= new Date(CPBA_CAMPANA_CIERRE_ISO).getTime()) {
        return 'Los resultados están disponibles tras el cierre del examen';
      }
      return `Los resultados se publicarán al cerrar el examen (${fechaHoraMadrid(CPBA_CAMPANA_CIERRE_ISO)})`;
    }

    const ahora = new Date();
    const fechaUso = new Date(consumible.usadoEn);
    const diasDesdeUso = Math.floor(
      (ahora.getTime() - fechaUso.getTime()) / (1000 * 60 * 60 * 24),
    );

    // Si han pasado menos de 5 días
    if (diasDesdeUso < 5) {
      const diasRestantes = 5 - diasDesdeUso;
      return `Puedes ver tus resultados durante ${diasRestantes} día${diasRestantes !== 1 ? 's' : ''} más`;
    }

    // Si tiene fecha de solución
    if (consumible.examen?.fechaSolucion) {
      const fechaSolucion = new Date(consumible.examen.fechaSolucion);
      if (ahora >= fechaSolucion) {
        return 'Los resultados están disponibles desde la fecha de solución';
      } else {
        const diasHastaSolucion = Math.ceil(
          (fechaSolucion.getTime() - ahora.getTime()) / (1000 * 60 * 60 * 24),
        );
        return `Los resultados estarán disponibles en ${diasHastaSolucion} día${diasHastaSolucion !== 1 ? 's' : ''} (${fechaSolucion.toLocaleDateString('es-ES')})`;
      }
    }

    return 'Los resultados no están disponibles actualmente. Contacta con el administrador para más información.';
  }

  /**
   * Abre el dialog para cambiar la oposición de una suscripción
   */
  abrirDialogCambioOposicion(suscripcion: Suscripcion): void {
    this.suscripcionParaCambio = suscripcion;
    this.showCambioOposicionDialog = true;
  }

  /**
   * Handler cuando se cierra el dialog de cambio de oposición
   */
  onCambioOposicionDialogClose(event?: { changed: boolean }): void {
    this.showCambioOposicionDialog = false;
    this.suscripcionParaCambio = null;

    if (event?.changed) {
      // Recargar datos del usuario
      this.store.dispatch(UserActions.loadUser());
    }
  }
}
