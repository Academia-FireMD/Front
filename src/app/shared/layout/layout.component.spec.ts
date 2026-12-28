import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { COMMON_TEST_PROVIDERS } from '../../testing';
import { environment } from '../../../environments/environment';

import { AppConfigService } from '../../services/app-config.service';
import { AuthService } from '../../services/auth.service';
import { EstadoModulos } from '../models/app-config.model';
import { ModuloApp } from '../models/modulo-app.enum';
import {
  SuscripcionStatus,
  SuscripcionTipo,
} from '../models/subscription.model';
import { Rol, Usuario } from '../models/user.model';
import { AppMenuItem, LayoutComponent } from './layout.component';

function makeUser(rol: Rol): Usuario {
  return {
    id: 1,
    email: 'x@y.com',
    rol,
    nombre: 'X',
    apellidos: 'Y',
    suscripciones: [],
  } as any;
}

function makeMockAppConfigService(allEnabled = true) {
  const cfg = signal({
    appName: 'A',
    logoUrl: null,
    primaryColor: '#FF0000',
    secondaryColor: '#00FF00',
    updatedAt: '2026-05-21T10:00:00Z',
  });
  const estado = signal<EstadoModulos>(
    Object.values(ModuloApp).reduce((acc, key) => {
      acc[key] = allEnabled;
      return acc;
    }, {} as EstadoModulos),
  );
  return {
    appConfig: cfg,
    estadoModulos: estado,
    isModuloHabilitado: (m: ModuloApp) => estado()[m] === true,
    modulosFailedToLoad: signal(false),
    isLoaded: signal(true),
    setEstado: estado.set.bind(estado),
  };
}

function findItemByLabel(
  items: AppMenuItem[],
  label: string,
): AppMenuItem | undefined {
  for (const i of items) {
    if (i.label === label) return i;
    if (i.items) {
      const found = findItemByLabel(i.items as AppMenuItem[], label);
      if (found) return found;
    }
  }
  return undefined;
}

describe('LayoutComponent', () => {
  let component: LayoutComponent;
  let fixture: ComponentFixture<LayoutComponent>;
  let appConfigService: ReturnType<typeof makeMockAppConfigService>;

  beforeEach(async () => {
    appConfigService = makeMockAppConfigService(true);
    await TestBed.configureTestingModule({
      declarations: [LayoutComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        { provide: AppConfigService, useValue: appConfigService },
        {
          provide: AuthService,
          useValue: {
            currentUser$: of(null),
            isImpersonating: () => false,
            logout$: () => of(true),
            stopImpersonation$: () => of({}),
            decodeToken: () => null,
          },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(LayoutComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // -------- D18 filter recursivo (T1) --------
  it('filterByModulo: parent TEST=OFF + child FLASHCARDS=ON → ambos ocultos', () => {
    const items: AppMenuItem[] = [
      {
        label: 'Test',
        modulo: ModuloApp.TEST,
        items: [
          { label: 'Realizar tests', modulo: ModuloApp.TEST },
          { label: 'Flashcards (override)', modulo: ModuloApp.FLASHCARDS },
        ],
      },
      { label: 'Profile' },
    ];
    const modulos = appConfigService.estadoModulos();
    const filtered = component.filterByModulo(
      items,
      { ...modulos, [ModuloApp.TEST]: false, [ModuloApp.FLASHCARDS]: true },
      false,
    );
    expect(findItemByLabel(filtered, 'Test')).toBeUndefined();
    expect(findItemByLabel(filtered, 'Flashcards (override)')).toBeUndefined();
    expect(findItemByLabel(filtered, 'Profile')).toBeDefined();
  });

  it('ALUMNO ve menú filtrado (TEST oculto si TEST=OFF)', () => {
    appConfigService.setEstado({
      ...appConfigService.estadoModulos(),
      [ModuloApp.TEST]: false,
    });
    const items: AppMenuItem[] = [
      { label: 'Test', modulo: ModuloApp.TEST, items: [{ label: 'X' }] },
      { label: 'Profile' },
    ];
    const filtered = component.filterByModulo(
      items,
      appConfigService.estadoModulos(),
      false,
    );
    expect(findItemByLabel(filtered, 'Test')).toBeUndefined();
  });

  it('filterByModulo: enlace directo con items:[] sobrevive (regresión Documentos/Planificación 2026-06-04)', () => {
    const items: AppMenuItem[] = [
      {
        label: 'Documentos',
        routerLink: '/app/documentacion/alumno',
        modulo: ModuloApp.DOCUMENTACION,
        items: [],
      },
      {
        label: 'Planificación de estudio',
        routerLink: '/app/planificacion/planificacion-mensual-alumno',
        modulo: ModuloApp.PLANIFICACION,
        items: [],
      },
      { label: 'Submenú vacío', items: [] }, // sin routerLink → debe podarse
    ];
    const modulos = appConfigService.estadoModulos();
    const filtered = component.filterByModulo(
      items,
      {
        ...modulos,
        [ModuloApp.DOCUMENTACION]: true,
        [ModuloApp.PLANIFICACION]: true,
      },
      false,
    );
    // Enlaces directos con items:[] NO se podan; el submenú vacío sí.
    expect(findItemByLabel(filtered, 'Documentos')).toBeDefined();
    expect(findItemByLabel(filtered, 'Planificación de estudio')).toBeDefined();
    expect(findItemByLabel(filtered, 'Submenú vacío')).toBeUndefined();
  });

  it('SUPERADMIN ve todo incluso si módulos OFF', () => {
    appConfigService.setEstado({
      ...appConfigService.estadoModulos(),
      [ModuloApp.TEST]: false,
    });
    const items: AppMenuItem[] = [
      { label: 'Test', modulo: ModuloApp.TEST, items: [{ label: 'X' }] },
    ];
    const filtered = component.filterByModulo(
      items,
      appConfigService.estadoModulos(),
      true,
    );
    expect(findItemByLabel(filtered, 'Test')).toBeDefined();
  });

  it('SUPERADMIN ve entrada Configuración; ADMIN no', () => {
    (component as any).currentUserSignal.set(makeUser(Rol.SUPERADMIN));
    const superItems = component.items();
    expect(findItemByLabel(superItems, 'Configuración')).toBeDefined();

    (component as any).currentUserSignal.set(makeUser(Rol.ADMIN));
    const adminItems = component.items();
    expect(findItemByLabel(adminItems, 'Configuración')).toBeUndefined();
  });

  // -------- Mis marcas en el menú del alumno (Fase 3) --------
  function makeAlumnoConSub(
    tipo: SuscripcionTipo = SuscripcionTipo.ADVANCED,
  ): Usuario {
    return {
      ...makeUser(Rol.ALUMNO),
      suscripciones: [{ tipo, status: SuscripcionStatus.ACTIVE }],
    } as any;
  }

  it('ofrece una sola entrada al Temario y vuelve a Documentos al desactivar Librillos', () => {
    const flag = jest.replaceProperty(environment, 'librillosMenu', true);
    try {
      (component as any).currentUserSignal.set(
        makeAlumnoConSub(SuscripcionTipo.BASIC),
      );
      expect(findItemByLabel(component.items(), 'Temario')).toMatchObject({
        routerLink: '/app/librillos',
        queryParams: { vista: 'documentos' },
      });
      expect(findItemByLabel(component.items(), 'Documentos')).toBeUndefined();

      appConfigService.setEstado({
        ...appConfigService.estadoModulos(),
        [ModuloApp.LIBRILLOS]: false,
      });
      expect(findItemByLabel(component.items(), 'Temario')).toBeUndefined();
      expect(findItemByLabel(component.items(), 'Documentos')?.routerLink).toBe(
        '/app/documentacion/alumno',
      );
    } finally {
      flag.restore();
    }
  });

  it('ALUMNO con suscripción ve "Mis marcas" en el menú, enlazando al histórico de física', () => {
    (component as any).currentUserSignal.set(makeAlumnoConSub());
    const items = component.items();

    const marcas = findItemByLabel(items, 'Mis marcas');
    expect(marcas).toBeDefined();
    expect(marcas?.routerLink).toBe('/app/planificacion-fisica/marcas');
    expect(marcas?.modulo).toBe(ModuloApp.PLANIFICACION_FISICA);
  });

  it('"Mis marcas" desaparece del menú si el tenant tiene PLANIFICACION_FISICA=OFF', () => {
    appConfigService.setEstado({
      ...appConfigService.estadoModulos(),
      [ModuloApp.PLANIFICACION_FISICA]: false,
    });
    (component as any).currentUserSignal.set(makeAlumnoConSub());

    expect(findItemByLabel(component.items(), 'Mis marcas')).toBeUndefined();
    // El hijo de física dentro del grupo "Planificación" se oculta por el
    // mismo filtro; el grupo sobrevive con el hijo de estudio.
    expect(
      findItemByLabel(component.items(), 'Planificación pruebas físicas'),
    ).toBeUndefined();
    expect(
      findItemByLabel(component.items(), 'Planificación de estudio'),
    ).toBeDefined();
  });

  it('ALUMNO sin suscripción vigente no ve "Mis marcas"', () => {
    (component as any).currentUserSignal.set(makeUser(Rol.ALUMNO)); // suscripciones: []

    expect(findItemByLabel(component.items(), 'Mis marcas')).toBeUndefined();
  });

  it('ALUMNO sin suscripción ve Simulador de nota dentro de Perfil cuando el módulo está activo', () => {
    appConfigService.setEstado({
      ...appConfigService.estadoModulos(),
      [ModuloApp.SIMULADOR_NOTA]: true,
    });
    (component as any).currentUserSignal.set(makeUser(Rol.ALUMNO));

    const menu = component.items();
    const perfil = menu.find((item) => item.label === 'Perfil');
    expect(perfil?.items?.map((item) => item.label)).toEqual([
      'Mi Perfil',
      'Simulador de nota',
      'Desconectarse',
    ]);
    expect(menu.some((item) => item.label === 'Simulador de nota')).toBe(false);
    const item = findItemByLabel(perfil?.items ?? [], 'Simulador de nota');
    expect(item?.routerLink).toBe('/app/simulador-nota');
    expect(item?.modulo).toBe(ModuloApp.SIMULADOR_NOTA);
  });

  it('oculta Simulador de nota cuando el módulo del tenant está apagado', () => {
    appConfigService.setEstado({
      ...appConfigService.estadoModulos(),
      [ModuloApp.SIMULADOR_NOTA]: false,
    });
    (component as any).currentUserSignal.set(makeUser(Rol.ALUMNO));

    expect(findItemByLabel(component.items(), 'Simulador de nota')).toBeUndefined();
    expect(
      component.items().find((item) => item.label === 'Perfil')?.items?.map(
        (item) => item.label,
      ),
    ).toEqual(['Mi Perfil', 'Desconectarse']);
  });

  it('ALUMNO sin suscripción puede encontrar sus cursos comprados y el catálogo', () => {
    (component as any).currentUserSignal.set(makeUser(Rol.ALUMNO));

    const menu = component.items();
    expect(findItemByLabel(menu, 'Mis cursos')?.routerLink).toBe('/app/cursos');
    expect(findItemByLabel(menu, 'Catálogo')?.routerLink).toBe(
      '/app/cursos/catalogo',
    );
    expect(findItemByLabel(menu, 'Clases grabadas')).toBeUndefined();
  });

  it.each([false, true])(
    'Cursos empieza desplegado para alumnos con suscripción=%s y permite plegarlo',
    (conSuscripcion) => {
      (component as any).currentUserSignal.set(
        conSuscripcion ? makeAlumnoConSub() : makeUser(Rol.ALUMNO),
      );
      const cursos = component.items().find((item) => item.label === 'Cursos')!;
      const misCursos = cursos.items!.find((item) => item.label === 'Mis cursos')!;

      expect(component.isParentCollapsed(misCursos)).toBe(false);
      component.toggleCollapse(cursos);
      expect(component.isParentCollapsed(misCursos)).toBe(true);
    },
  );

  // -------- Grupo Planificación (feedback Sergio 2026-07-24) --------
  describe('grupo Planificación (feedback Sergio 2026-07-24)', () => {
    it('ADVANCED: grupo "Planificación" abre el asistente y conserva pruebas físicas', () => {
      (component as any).currentUserSignal.set(
        makeAlumnoConSub(SuscripcionTipo.ADVANCED),
      );
      const menu = component.items();

      const grupo = menu.find((i) => i.label === 'Planificación');
      expect(grupo).toBeDefined();
      const labels = (grupo!.items as AppMenuItem[]).map((i) => i.label);
      expect(labels).toEqual([
        'Planificación de estudio',
        'Planificación pruebas físicas',
      ]);
      expect((grupo!.items as AppMenuItem[])[0].routerLink).toBe(
        '/app/planificacion/configuracion-alumno',
      );
      expect((grupo!.items as AppMenuItem[])[1].routerLink).toBe(
        '/app/planificacion-fisica',
      );
    });

    it('BASIC: hijo estudio bloqueado (locked-menu-item + upsell), hijo físicas visible', () => {
      (component as any).currentUserSignal.set(
        makeAlumnoConSub(SuscripcionTipo.BASIC),
      );
      const menu = component.items();

      const grupo = menu.find((i) => i.label === 'Planificación');
      expect(grupo).toBeDefined();
      const hijos = grupo!.items as AppMenuItem[];
      expect(hijos[0].styleClass).toBe('locked-menu-item');
      expect(hijos[0].routerLink).toBeUndefined();
      // El 403 de tier lo resuelve la vista (píldora de upsell).
      expect(hijos[1].routerLink).toBe('/app/planificacion-fisica');
    });

    it.each([SuscripcionTipo.NORMAL, SuscripcionTipo.PRO])(
      '%s: mantiene acceso al asistente de planificación', (tipo) => {
        (component as any).currentUserSignal.set(makeAlumnoConSub(tipo));
        expect(findItemByLabel(component.items(), 'Planificación de estudio')?.routerLink)
          .toBe('/app/planificacion/configuracion-alumno');
      },
    );

    it('sin suscripción vigente: el grupo no aparece', () => {
      (component as any).currentUserSignal.set(makeUser(Rol.ALUMNO)); // suscripciones: []
      const menu = component.items();

      expect(menu.find((i) => i.label === 'Planificación')).toBeUndefined();
    });

    it('"Planificación mensual" y "Planificación física" ya no existen como items planos', () => {
      (component as any).currentUserSignal.set(makeAlumnoConSub());
      const menu = component.items();

      expect(findItemByLabel(menu, 'Planificación mensual')).toBeUndefined();
      expect(findItemByLabel(menu, 'Planificación física')).toBeUndefined();
    });

    it('"Mis marcas" sigue siendo item propio (fuera del grupo)', () => {
      (component as any).currentUserSignal.set(makeAlumnoConSub());
      const menu = component.items();

      const marcas = menu.find((i) => i.label === 'Mis marcas');
      expect(marcas).toBeDefined();
      expect(marcas?.routerLink).toBe('/app/planificacion-fisica/marcas');
    });

    it('grupo se poda si ambos módulos hijos están OFF (sin header huérfano)', () => {
      appConfigService.setEstado({
        ...appConfigService.estadoModulos(),
        [ModuloApp.PLANIFICACION]: false,
        [ModuloApp.PLANIFICACION_FISICA]: false,
      });
      (component as any).currentUserSignal.set(makeAlumnoConSub());

      expect(
        component.items().find((i) => i.label === 'Planificación'),
      ).toBeUndefined();
    });
  });

  // -------- T5 logo fallback --------
  it('onLogoError cae al fallback /white_logo.png', () => {
    const img = document.createElement('img');
    img.src = 'https://broken/logo.png';
    const event = { target: img } as unknown as Event;
    component.onLogoError(event);
    expect(img.src).toContain('/white_logo.png');
  });
});
