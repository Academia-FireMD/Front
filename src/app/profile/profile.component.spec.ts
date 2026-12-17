import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { COMMON_TEST_PROVIDERS } from '../testing';
import { AppConfigService } from '../services/app-config.service';
import { AuthService } from '../services/auth.service';
import { EstadoModulos } from '../shared/models/app-config.model';
import { ModuloApp } from '../shared/models/modulo-app.enum';
import { CompraFiscalService } from '../compras/compra-fiscal.service';

import { ProfileComponent } from './profile.component';

function makeMockAppConfigService(planificacionFisicaEnabled = true) {
  const estado = signal<EstadoModulos>(
    Object.values(ModuloApp).reduce((acc, key) => {
      acc[key] =
        key === ModuloApp.PLANIFICACION_FISICA
          ? planificacionFisicaEnabled
          : true;
      return acc;
    }, {} as EstadoModulos),
  );
  return {
    appConfig: signal({
      appName: 'AcmeAcademy',
      logoUrl: null,
      primaryColor: '#123456',
      secondaryColor: '#abcdef',
      updatedAt: '2026-05-21T10:00:00Z',
    }),
    estadoModulos: estado,
    isModuloHabilitado: (m: ModuloApp) => estado()[m] === true,
    modulosFailedToLoad: signal(false),
    isLoaded: signal(true),
    setEstado: estado.set.bind(estado),
  };
}

describe('ProfileComponent', () => {
  let component: ProfileComponent;
  let fixture: ComponentFixture<ProfileComponent>;
  let mockAuthService: { getWpSsoUrl$: jest.Mock };
  let appConfigService: ReturnType<typeof makeMockAppConfigService>;

  beforeEach(async () => {
    mockAuthService = {
      getWpSsoUrl$: jest.fn().mockReturnValue(
        of({
          url: 'https://staging2.tecnikafire.com/wp-json/tecnika/v1/sso?token=tok.en.sig',
        }),
      ),
    };
    appConfigService = makeMockAppConfigService(true);

    await TestBed.configureTestingModule({
      declarations: [ProfileComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        {
          provide: CompraFiscalService,
          useValue: {
            ejecutarConDatosFiscales: (compra: () => unknown) => compra(),
          },
        },
        // Override AuthService con mock que tiene getWpSsoUrl$
        { provide: AuthService, useValue: mockAuthService },
        {
          provide: AppConfigService,
          useValue: { ...appConfigService, applyCssVars: jest.fn() },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
  });

  it('el formulario guarda una sola vez el snapshot del usuario y espera antes de salir', async () => {
    const result = new Subject<any>();
    const updateUser = jest.fn().mockReturnValue(result);
    (component as any).userService = { updateUser };
    component.user = {
      id: 42,
      rol: 'ALUMNO',
      nombre: 'Lucía',
      apellidos: 'Soler',
      dni: '00000000T',
      metodoCalificacion: 'A1_E1_3_B0',
      esTutor: true,
    } as any;
    const pending = component.saveProfile();
    const salida = component.prepararSalida();
    await component.saveProfile();
    component.user!.nombre = 'Edición posterior';
    expect(updateUser).toHaveBeenCalledTimes(1);
    expect(updateUser).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ nombre: 'Lucía', dni: '00000000T' }),
    );
    expect(updateUser.mock.calls[0][1]).not.toHaveProperty('esTutor');
    expect(salida).toBeInstanceOf(Promise);
    result.next({});
    await pending;
    await expect(salida).resolves.toBe(true);
    expect(component.guardandoPerfil).toBe(false);
  });
  it('un error de guardado conserva el formulario y permite reintentar', async () => {
    const updateUser = jest
      .fn()
      .mockReturnValue(throwError(() => new Error('No se guardó')));
    (component as any).userService = { updateUser };
    component.user = {
      id: 42,
      rol: 'ADMIN',
      nombre: 'Lucía',
      apellidos: 'Soler',
      esTutor: true,
    } as any;
    await component.saveProfile();
    expect(component.errorEdicionPerfil).toBe('No se guardó');
    expect(component.user!.nombre).toBe('Lucía');
    expect(component.guardandoPerfil).toBe(false);
    updateUser.mockReturnValue(of({}));
    await component.saveProfile();
    expect(updateUser).toHaveBeenCalledTimes(2);
    expect(updateUser.mock.calls[1][1].esTutor).toBe(true);
    expect(component.errorEdicionPerfil).toBe('');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('descarta el borrador del diálogo sin modificar los datos del perfil', () => {
    component.user = {
      id: 42,
      rol: 'ALUMNO',
      nombre: 'Lucía',
      apellidos: 'Soler',
    } as any;
    component.abrirEdicionPerfil();
    component.perfilEdicion!.nombre = 'Cambio sin guardar';
    component.cerrarEdicionPerfil();
    expect(component.user!.nombre).toBe('Lucía');
    expect(component.perfilEdicion).toBeNull();
    expect(component.mostrarEdicionPerfil).toBe(false);
  });

  it('no vuelve a abrir automáticamente la ficha incompleta tras descartarla', () => {
    component.user = { id: 98765, rol: 'ALUMNO' } as any;
    localStorage.setItem('onboarding_shown_98765', 'true');
    jest.spyOn(component, 'isOnboardingComplete').mockReturnValue(false);

    try {
      (component as any).checkFirstTimeAccess();
      expect(component.showOnboardingModal).toBe(false);
    } finally {
      localStorage.removeItem('onboarding_shown_98765');
    }
  });

  it('lleva la gestión de planificación al shell/wizard, sin autoasignador legacy', () => {
    const router = TestBed.inject(Router);

    component.irAPlanificacion();

    expect(router.navigate).toHaveBeenCalledWith([
      '/app/planificacion/configuracion-alumno',
    ]);
  });

  it('expone el test de perfil solo con PLANIFICACION_AUTOASIGNACION activo', () => {
    expect(component.planificacionAutoasignacionHabilitada()).toBe(true);
    appConfigService.setEstado({
      ...appConfigService.estadoModulos(),
      [ModuloApp.PLANIFICACION_AUTOASIGNACION]: false,
    });
    expect(component.planificacionAutoasignacionHabilitada()).toBe(false);
  });

  it('la ficha no persiste ni reinterpreta preferencias de planificación legadas', async () => {
    const router = TestBed.inject(Router);
    (router.navigate as jest.Mock).mockClear();
    const updateOnboardingData$ = jest.fn().mockReturnValue(of(null));
    (component as any).userService = { updateOnboardingData$ };
    component.user = {
      tipoOposicion: ['MADRID'],
      nivelOposicion: 'INICIACION',
      tipoDePlanificacionDuracionDeseada: 'FRANJA_CUATRO_A_SEIS_HORAS',
    } as any;

    await component.onOnboardingUpdated({
      tipoOposicion: ['VALENCIA_AYUNTAMIENTO'] as any,
      nivelOposicion: 'AVANZADO' as any,
      tipoDePlanificacionDuracionDeseada: 'FRANJA_SEIS_A_OCHO_HORAS' as any,
    });

    expect(router.navigate).not.toHaveBeenCalled();
    expect(updateOnboardingData$).toHaveBeenCalledWith(
      expect.not.objectContaining({
        tipoOposicion: expect.anything(),
        nivelOposicion: expect.anything(),
        tipoDePlanificacionDuracionDeseada: expect.anything(),
      }),
    );
  });

  it('un fallo al consultar la configuración no se presenta como pendiente', async () => {
    (component as any).autoasignacionService = {
      getConfiguracion$: () => throwError(() => new Error('sin conexión')),
    };
    await (component as any).cargarConfiguracionPlanificacion();
    expect(component.configuracionPlanificacion).toBeNull();
    expect(component.configuracionPlanificacionCargando).toBe(false);
    expect(component.configuracionPlanificacionError).toBe(true);
  });

  describe('progreso de ficha sin campos legados de planificación', () => {
    it('no cuenta una oposición antigua vacía', () => {
      component.onboardingData = {
        tipoOposicion: [],
        nivelOposicion: 'INICIACION',
      } as any;
      expect(component.getOnboardingCompletionPercentage()).toBe(0);
    });

    it('tampoco cuenta una oposición antigua rellenada', () => {
      component.onboardingData = {
        tipoOposicion: ['MADRID'],
        nivelOposicion: 'INICIACION',
      } as any;
      expect(component.getOnboardingCompletionPercentage()).toBe(0);
    });
  });

  it('menú de suscripción (WP-linked) incluye "Cambiar tarjeta de pago"', () => {
    component.user = { woocommerceCustomerId: 53 } as any;
    const items = component.getSubscriptionMenuItems({
      status: 'ACTIVE',
    } as any);
    expect(items.map((i: any) => i.label)).toContain('Cambiar tarjeta de pago');
  });

  it('alumno "en negro" (no WP-linked) NO ve "Cambiar tarjeta de pago"', () => {
    component.user = { woocommerceCustomerId: null } as any;
    const items = component.getSubscriptionMenuItems({
      status: 'ACTIVE',
    } as any);
    expect(items.map((i: any) => i.label)).not.toContain(
      'Cambiar tarjeta de pago',
    );
  });

  describe('abrirCambioTarjeta — SSO con magic-link', () => {
    it('cuando el backend devuelve la URL SSO, la usa para navegar (no el fallback)', async () => {
      const ssoUrl =
        'https://staging2.tecnikafire.com/wp-json/tecnika/v1/sso?token=tok.en.sig';
      mockAuthService.getWpSsoUrl$.mockReturnValue(of({ url: ssoUrl }));

      // Ventana simulada que acepta location.href y opener
      const mockWindow = {
        closed: false,
        location: { href: '' },
        opener: {} as any,
      } as any;
      const openSpy = jest
        .spyOn(window, 'open')
        .mockReturnValueOnce(mockWindow); // primera apertura (vacía, síncrona)

      await component.abrirCambioTarjeta();

      // La ventana vacía fue abierta de forma síncrona SIN la flag 'noopener':
      // con 'noopener' el navegador devuelve null y perderíamos la referencia,
      // dejando la pestaña en about:blank (bug prod 2026-06-22).
      expect(openSpy).toHaveBeenCalledWith('', '_blank');
      // opener se anula a mano para conservar la protección anti tabnabbing.
      expect(mockWindow.opener).toBeNull();
      // Su location.href fue actualizado a la URL SSO
      expect(mockWindow.location.href).toBe(ssoUrl);
      // NO se abrió una segunda ventana con la URL de fallback
      expect(openSpy).toHaveBeenCalledTimes(1);

      openSpy.mockRestore();
    });

    it('REGRESIÓN: la apertura síncrona NUNCA usa la flag "noopener" (devuelve null → about:blank)', async () => {
      const ssoUrl =
        'https://staging2.tecnikafire.com/wp-json/tecnika/v1/sso?token=tok.en.sig';
      mockAuthService.getWpSsoUrl$.mockReturnValue(of({ url: ssoUrl }));

      const mockWindow = {
        closed: false,
        location: { href: '' },
        opener: {} as any,
      } as any;
      const openSpy = jest
        .spyOn(window, 'open')
        .mockReturnValueOnce(mockWindow);

      await component.abrirCambioTarjeta();

      // La primera llamada (apertura síncrona) jamás debe llevar 'noopener',
      // porque haría que window.open devuelva null en el navegador real.
      const primeraLlamada = openSpy.mock.calls[0];
      expect(primeraLlamada).not.toContain('noopener');
      // Y la pestaña efectivamente se navega (no se queda en about:blank).
      expect(mockWindow.location.href).toBe(ssoUrl);

      openSpy.mockRestore();
    });

    it('guard anti open-redirect: si la URL SSO NO es de nuestro WordPress, degrada al fallback WP plano', async () => {
      // El backend (comprometido/buggy) devuelve una URL de otro origen.
      mockAuthService.getWpSsoUrl$.mockReturnValue(
        of({ url: 'https://evil.example.com/phishing?token=x' }),
      );

      const mockWindow = {
        closed: false,
        location: { href: '' },
        opener: {} as any,
      } as any;
      const openSpy = jest
        .spyOn(window, 'open')
        .mockReturnValueOnce(mockWindow);
      (component as any).wordpressUrl = 'https://staging2.tecnikafire.com';

      await component.abrirCambioTarjeta();

      // NO navegó al destino ajeno; cayó al subscriptions de NUESTRO WP.
      expect(mockWindow.location.href).not.toContain('evil.example.com');
      expect(mockWindow.location.href).toBe(
        'https://staging2.tecnikafire.com/mi-cuenta/subscriptions/',
      );
      openSpy.mockRestore();
    });

    it('cuando el backend falla, usa la URL plana de WP como fallback', async () => {
      mockAuthService.getWpSsoUrl$.mockReturnValue(
        throwError(() => new Error('500 Server Error')),
      );

      const mockWindow = { closed: false, location: { href: '' } } as any;
      const openSpy = jest
        .spyOn(window, 'open')
        .mockReturnValueOnce(mockWindow);

      // wordpressUrl del environment de test
      (component as any).wordpressUrl = 'https://staging2.tecnikafire.com';

      await component.abrirCambioTarjeta();

      expect(mockWindow.location.href).toContain('/mi-cuenta/subscriptions/');
      openSpy.mockRestore();
    });

    it('cuando la ventana fue bloqueada (null), abre la URL SSO con window.open', async () => {
      const ssoUrl =
        'https://staging2.tecnikafire.com/wp-json/tecnika/v1/sso?token=tok.en.sig';
      mockAuthService.getWpSsoUrl$.mockReturnValue(of({ url: ssoUrl }));

      const openSpy = jest
        .spyOn(window, 'open')
        .mockReturnValueOnce(null as any) // ventana bloqueada por el navegador
        .mockReturnValueOnce({} as any); // segunda apertura con la URL resuelta

      await component.abrirCambioTarjeta();

      // Segunda apertura fue con la URL SSO real
      expect(openSpy).toHaveBeenNthCalledWith(2, ssoUrl, '_blank', 'noopener');

      openSpy.mockRestore();
    });

    it('cuando ventana bloqueada y backend falla, abre el fallback con window.open', async () => {
      mockAuthService.getWpSsoUrl$.mockReturnValue(
        throwError(() => new Error('error')),
      );

      const openSpy = jest
        .spyOn(window, 'open')
        .mockReturnValueOnce(null as any)
        .mockReturnValueOnce({} as any);

      (component as any).wordpressUrl = 'https://staging2.tecnikafire.com';

      await component.abrirCambioTarjeta();

      expect(openSpy).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('/mi-cuenta/subscriptions/'),
        '_blank',
        'noopener',
      );

      openSpy.mockRestore();
    });

    it('el ítem de menú "Cambiar tarjeta de pago" abre la guía paso-a-paso (no navega directo)', () => {
      component.user = { woocommerceCustomerId: 53 } as any;
      const items = component.getSubscriptionMenuItems({
        status: 'ACTIVE',
      } as any);
      const item = items.find(
        (i: any) => i.label === 'Cambiar tarjeta de pago',
      );
      const openSpy = jest.spyOn(window, 'open');

      expect(component.showGuiaCambioTarjetaDialog).toBe(false);
      item.command();

      expect(component.showGuiaCambioTarjetaDialog).toBe(true);
      // El menú NO abre ventana directamente; eso ocurre al pulsar "Continuar".
      expect(openSpy).not.toHaveBeenCalled();
      openSpy.mockRestore();
    });

    it('"Continuar" cierra la guía y lanza el flujo real de cambio de tarjeta', async () => {
      const ssoUrl =
        'https://staging2.tecnikafire.com/wp-json/tecnika/v1/sso?token=tok.en.sig';
      mockAuthService.getWpSsoUrl$.mockReturnValue(of({ url: ssoUrl }));
      (component as any).wordpressUrl = 'https://staging2.tecnikafire.com';
      component.showGuiaCambioTarjetaDialog = true;

      const mockWindow = {
        closed: false,
        location: { href: '' },
        opener: {} as any,
      } as any;
      const openSpy = jest
        .spyOn(window, 'open')
        .mockReturnValueOnce(mockWindow);

      component.continuarCambioTarjeta();
      await Promise.resolve();
      await Promise.resolve();

      expect(component.showGuiaCambioTarjetaDialog).toBe(false);
      expect(openSpy).toHaveBeenCalledWith('', '_blank');
      expect(mockWindow.location.href).toBe(ssoUrl);
      openSpy.mockRestore();
    });
  });

  describe('tarjeta "Mis marcas" (Fase 3)', () => {
    it('irAMarcas navega al histórico de marcas personales de física', () => {
      const router = TestBed.inject(Router);

      component.irAMarcas();

      expect(router.navigate).toHaveBeenCalledWith([
        '/app/planificacion-fisica',
        'marcas',
      ]);
    });

    it('renderiza la tarjeta de marcas para un alumno cuando PLANIFICACION_FISICA está habilitada', () => {
      component.user = { rol: 'ALUMNO' } as any;
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector(
        '[data-testid="profile-marcas-card"]',
      );
      expect(card).toBeTruthy();
    });

    it('NO renderiza la tarjeta de marcas para un alumno cuando PLANIFICACION_FISICA está deshabilitada', () => {
      appConfigService.setEstado({
        ...appConfigService.estadoModulos(),
        [ModuloApp.PLANIFICACION_FISICA]: false,
      });

      component.user = { rol: 'ALUMNO' } as any;
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector(
        '[data-testid="profile-marcas-card"]',
      );
      expect(card).toBeFalsy();
    });
  });

  describe('resumen de accesos', () => {
    beforeEach(() => {
      jest.spyOn(component, 'ngOnInit').mockImplementation(() => {});
      component.cursosCargando = false;
    });

    it('muestra solo un estado vacío compacto cuando no hay accesos', () => {
      component.user = { rol: 'ALUMNO', consumibles: [] } as any;
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector(
        '[data-testid="profile-accesos-card"]',
      );
      expect(card.querySelector('.accesos-empty')).toBeTruthy();
      expect(card.querySelector('.accesos-tabs')).toBeFalsy();
      expect(card.textContent).toContain('Explorar la tienda');
    });

    it('separa simulacros y cursos y abre el curso desde el perfil', () => {
      const router = TestBed.inject(Router);
      component.user = {
        rol: 'ALUMNO',
        consumibles: [
          {
            id: 1,
            tipo: 'SIMULACRO',
            estado: 'ACTIVADO',
            sku: 'SIM-1',
            examen: { id: 2, titulo: 'Simulacro de prueba' },
          },
        ],
      } as any;
      component.cursos = [
        {
          id: 3,
          curso: {
            id: 4,
            titulo: 'Opositor de Élite nivel 1',
            slug: 'opositor-de-elite-nivel-1',
          },
          expiraEn: '2026-12-07T12:39:00.000Z',
        },
      ] as any;
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector(
        '[data-testid="profile-accesos-card"]',
      );
      expect(card.querySelectorAll('.accesos-tabs button')).toHaveLength(2);
      expect(card.textContent).toContain('Opositor de Élite nivel 1');
      expect(card.textContent).not.toContain('Simulacro de prueba');
      (
        Array.from(
          card.querySelectorAll('.accesos-tabs button'),
        ) as HTMLButtonElement[]
      )
        .find((b) => b.textContent?.includes('Simulacros'))!
        .click();
      fixture.detectChanges();
      expect(card.textContent).toContain('Simulacro de prueba');
      expect(card.textContent).not.toContain('Opositor de Élite nivel 1');
      (
        Array.from(
          card.querySelectorAll('.accesos-tabs button'),
        ) as HTMLButtonElement[]
      )
        .find((b) => b.textContent?.includes('Cursos'))!
        .click();
      fixture.detectChanges();
      expect(card.textContent).toContain('07/12/2026');
      (Array.from(card.querySelectorAll('button')) as HTMLButtonElement[])
        .find((b) => b.textContent?.includes('Ver curso'))!
        .click();
      expect(router.navigate).toHaveBeenCalledWith([
        '/app/cursos',
        'opositor-de-elite-nivel-1',
      ]);
    });

    it('muestra Abrir para el acceso específico CPBA y navega a la ficha por SKU', async () => {
      const router = TestBed.inject(Router);
      const consumible = {
        id: 9,
        tipo: 'SIMULACRO',
        estado: 'ACTIVADO',
        sku: 'CPBA-SIMULACRO-GRATIS-2026',
        examen: { id: 88, titulo: 'Simulacro CPBA' },
      } as any;
      const buscar = jest.fn(() => of({ examen: { id: 88 } }));
      (component as any).examenesService = { buscarSimulacroPorSku$: buscar };

      expect(component.getEtiquetaAccionConsumible(consumible)).toBe('Abrir');
      await component.usarConsumible(consumible);

      expect(buscar).toHaveBeenCalledWith('CPBA-SIMULACRO-GRATIS-2026');
      expect(router.navigate).toHaveBeenCalledWith([
        '/simulacros/realizar-simulacro',
        88,
      ]);
    });

    it('mantiene los resultados CPBA bloqueados hasta el cierre', () => {
      jest.useFakeTimers();
      try {
        jest.setSystemTime(new Date('2026-12-29T12:00:00.000Z'));
        const consumible = {
          estado: 'USADO',
          sku: 'CPBA-SIMULACRO-GRATIS-2026',
          usadoEn: '2026-12-28T10:00:00.000Z',
        } as any;
        expect(component.puedeVerResultados(consumible)).toBe(false);
        expect(component.getMensajeAccesoResultados(consumible)).toContain(
          'cerrar el examen',
        );

        jest.setSystemTime(new Date('2026-12-31T10:00:00.000Z'));
        expect(component.puedeVerResultados(consumible)).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('tarjeta Simulador de nota', () => {
    it('se muestra a ALUMNO sin suscripción cuando el módulo está activo', () => {
      appConfigService.setEstado({
        ...appConfigService.estadoModulos(),
        [ModuloApp.SIMULADOR_NOTA]: true,
      });
      component.user = { rol: 'ALUMNO', suscripciones: [] } as any;
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector(
        '[data-testid="profile-simulador-nota-card"]',
      );
      expect(card).toBeTruthy();
    });

    it('navega a la ruta privada del simulador', () => {
      component.irASimuladorNota();

      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([
        '/app/simulador-nota',
      ]);
    });

    it('se oculta cuando el módulo está apagado', () => {
      appConfigService.setEstado({
        ...appConfigService.estadoModulos(),
        [ModuloApp.SIMULADOR_NOTA]: false,
      });
      component.user = { rol: 'ALUMNO', suscripciones: [] } as any;
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="profile-simulador-nota-card"]',
        ),
      ).toBeNull();
    });
  });
});
