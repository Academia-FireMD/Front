import { Rol } from '../models/user.model';
import {
  filtrosBanco,
  motivoNoEliminableBanco,
  origenEntradaBanco,
  puedeEliminarEnBanco,
} from './filtros-banco';

describe('filtros de los bancos', () => {
  it('limita la selección de admin a academia y conserva el origen de consulta', () => {
    const consulta = {
      origen: 'ALUMNOS',
      temaId: { in: [3] },
      generadoPorIA: false,
    };

    expect(filtrosBanco(consulta, true, true)).toEqual({
      ...consulta,
      origen: 'ACADEMIA',
    });
    expect(filtrosBanco(consulta, true, false)).toEqual(consulta);
    expect(filtrosBanco(consulta, false, true)).toEqual({
      temaId: { in: [3] },
      generadoPorIA: false,
    });
    expect(filtrosBanco({}, true, false)).toBeUndefined();
  });

  it('envía desde el comienzo del primer día y antes del comienzo del día siguiente al último', () => {
    const creadaDesde = '2026-10-24';
    const creadaHasta = '2026-10-25';
    const gte = new Date(2026, 9, 24).toISOString();
    const lt = new Date(2026, 9, 26).toISOString();

    expect(filtrosBanco({ creadaDesde, creadaHasta }, false, false)).toEqual({
      createdAt: { gte, lt },
    });
    expect(filtrosBanco({ creadaHasta }, false, false)).toEqual({
      createdAt: { lt },
    });
    expect(
      filtrosBanco({ creadaDesde: '2026-02-31' }, false, false),
    ).toBeUndefined();
  });

  it('muestra la papelera de academia y de material propio según el listado', () => {
    const alumno = { createdBy: { rol: Rol.ALUMNO }, createdById: 7 };
    const academia = { createdBy: { rol: Rol.ADMIN } };
    const actorAdmin = { id: 1, rol: Rol.ADMIN };
    const actorAlumno = { id: 7, rol: Rol.ALUMNO };

    expect(origenEntradaBanco({ createdBy: null })).toBe('ACADEMIA');
    expect(origenEntradaBanco({ createdById: null })).toBe('ACADEMIA');
    expect(
      origenEntradaBanco({ createdById: 5, createdBy: null }),
    ).toBeUndefined();
    expect(
      origenEntradaBanco({ createdById: 5, createdBy: {} }),
    ).toBeUndefined();
    expect(origenEntradaBanco({ createdBy: { rol: Rol.SUPERADMIN } })).toBe(
      'ACADEMIA',
    );
    expect(motivoNoEliminableBanco(alumno, actorAdmin, true)).toMatch(
      /academia/,
    );
    expect(motivoNoEliminableBanco(academia, actorAdmin, true)).toBeUndefined();
    expect(motivoNoEliminableBanco(alumno, actorAlumno, false)).toBeUndefined();
    expect(
      motivoNoEliminableBanco(
        { ...alumno, createdById: 8 },
        actorAlumno,
        false,
      ),
    ).toMatch(/propio material/);
    expect(
      motivoNoEliminableBanco({ ...alumno, examenId: 7 }, actorAlumno, false),
    ).toMatch(/examen/);
    expect(motivoNoEliminableBanco({}, actorAdmin, true)).toBeDefined();
  });

  it('habilita las acciones sólo en el banco correspondiente al rol', () => {
    expect(puedeEliminarEnBanco(null, false)).toBe(false);
    expect(puedeEliminarEnBanco({ id: 1, rol: Rol.ADMIN }, false)).toBe(false);
    expect(puedeEliminarEnBanco({ id: 8, rol: Rol.ALUMNO }, true)).toBe(false);
    expect(puedeEliminarEnBanco({ id: 1, rol: Rol.SUPERADMIN }, true)).toBe(
      true,
    );
  });
});
