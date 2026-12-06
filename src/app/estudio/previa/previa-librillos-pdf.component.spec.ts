import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '../../services/auth.service';
import { COMMON_TEST_PROVIDERS } from '../../testing';
import { PreviaLibrillosPdfComponent } from './previa-librillos-pdf.component';

jest.mock('./previa-librillos-pdf.component-worker', () => ({
  crearWorkerPdf: jest.fn(),
}));

describe('Guardado de salida en un PDF con cuaderno legado', () => {
  const clave = 'previa-librillo:fixture:legado';
  let visor: PreviaLibrillosPdfComponent;
  let fixture: ComponentFixture<PreviaLibrillosPdfComponent>;

  beforeEach(() => {
    localStorage.removeItem(clave);
    TestBed.configureTestingModule({
      imports: [PreviaLibrillosPdfComponent],
      providers: [
        ...COMMON_TEST_PROVIDERS,
        {
          provide: AuthService,
          useValue: {
            sessionSnapshot: () => ({ sub: '17' }),
            isSessionCurrent: () => true,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(PreviaLibrillosPdfComponent);
    visor = fixture.componentInstance;
    // La clave se conoce al abrir el PDF. El test no necesita cargar sus bytes.
    visor['clave'] = clave;
  });

  afterEach(() => localStorage.removeItem(clave));

  it('no guarda cuaderno ni posición en una previa administrativa aun con una edición', async () => {
    fixture.componentRef.setInput('previaAdmin', true);
    visor.edicion.set({ doc: 46, revision: 'a'.repeat(64) });
    const perfil = visor.perfil;
    const editar = jest.spyOn(perfil, 'editar');
    const reiniciar = jest.spyOn(perfil, 'reiniciar');
    const reintentar = jest.spyOn(perfil, 'reintentar');
    const guardar = jest.spyOn(perfil, 'guardarAntesDeSalir');
    const escritura = jest.spyOn(Storage.prototype, 'setItem');
    try {
      visor.editarNota('No se debe guardar');
      visor.activarHerramienta('escribir');
      expect(visor.herramienta()).toBe('leer');
      await visor.reiniciarCuaderno();
      await visor.reintentarPerfil();
      expect(await visor.guardarAntesDeSalir()).toBe(true);
      expect(visor.anotacion().nota).toBe('');
      expect(editar).not.toHaveBeenCalled();
      expect(reiniciar).not.toHaveBeenCalled();
      expect(reintentar).not.toHaveBeenCalled();
      expect(guardar).not.toHaveBeenCalled();
      expect(escritura).not.toHaveBeenCalled();
      expect(localStorage.getItem(clave)).toBeNull();
    } finally {
      escritura.mockRestore();
    }
  });

  it('solo bloquea cambios de contenido pendientes y permite reintentar', async () => {
    const escritura = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('sin espacio');
      });
    try {
      expect(await visor.guardarAntesDeSalir()).toBe(true);
      expect(visor.estadoGuardadoAlSalir()).toBe('guardado');
      visor.editarNota('Nota de prueba');
      expect(await visor.guardarAntesDeSalir()).toBe(false);
      expect(visor.estadoGuardadoAlSalir()).toBe('fallo');
    } finally {
      escritura.mockRestore();
    }
    expect(await visor.guardarAntesDeSalir()).toBe(true);
    expect(visor.estadoGuardadoAlSalir()).toBe('local');
    expect(localStorage.getItem(clave)).toContain('Nota de prueba');
  });
});
