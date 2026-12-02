import { Rol } from '../models/user.model';
import {
  filtrosBanco,
  origenEntradaBanco,
  permiteEliminarEntradaBanco,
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
    const alumno = { createdBy: { rol: Rol.ALUMNO } };
    const academia = { createdBy: { rol: Rol.ADMIN } };

    expect(origenEntradaBanco({ createdBy: null })).toBe('ACADEMIA');
    expect(origenEntradaBanco({ createdBy: { rol: Rol.SUPERADMIN } })).toBe(
      'ACADEMIA',
    );
    expect(permiteEliminarEntradaBanco(alumno, true)).toBe(false);
    expect(permiteEliminarEntradaBanco(academia, true)).toBe(true);
    expect(permiteEliminarEntradaBanco(alumno, false)).toBe(true);
    expect(permiteEliminarEntradaBanco({ examenId: 7 }, false)).toBe(false);
    expect(permiteEliminarEntradaBanco({}, true)).toBe(false);
  });
});
