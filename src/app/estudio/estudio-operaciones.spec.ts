import { operacionEstudio } from './estudio-operaciones';

const psico = { tipo: 'psico' } as const;
const librillo = { tipo: 'librillo', documentoId: 14 } as const;

describe('operaciones del visor', () => {
  it.each([
    ['/admin/weeks', 'GET'],
    ['https://example.test/psico/me', 'GET'],
    ['/week/start?p=cv&other=1', 'POST'],
    ['/me', 'POST'],
    ['/week/answer?p=cv', 'POST'],
  ])('descarta %s %s fuera del contrato del visor', (path, method) => {
    expect(operacionEstudio(psico, { path, method })).toBeNull();
  });

  it('fija el recurso y transporta únicamente los campos del intento', () => {
    expect(
      operacionEstudio(psico, {
        path: '/week/answer?p=cam',
        method: 'POST',
        body: {
          week: '2026-S47',
          attemptId: 'intento-1',
          base: 2,
          i: 3,
          sel: -1,
          opId: 'operacion-1',
          usuarioId: 9,
        },
      }),
    ).toEqual({
      path: '/week/answer',
      method: 'POST',
      perfil: 'cam',
      body: {
        week: '2026-S47',
        attemptId: 'intento-1',
        base: 2,
        i: 3,
        sel: -1,
        opId: 'operacion-1',
      },
    });
  });

  it('permite una eliminación con ancla estable dentro del documento actual', () => {
    const partes = { notas12345678901234567890: { base: 1, at: 2, j: null } };
    expect(
      operacionEstudio(librillo, { op: 'guardar', payload: partes, doc: 99 }),
    ).toEqual({
      method: 'POST',
      path: '/guardar',
      body: { partes, borrado: 0 },
    });
    expect(
      operacionEstudio(librillo, { op: 'leer', payload: ['other'] }),
    ).toBeNull();
  });

  it('envía la revisión del borrado sin aceptar un documento ni partes ajenos', () => {
    expect(
      operacionEstudio(librillo, {
        op: 'borrar',
        borrado: 2,
        doc: 99,
        payload: { estado: {} },
      }),
    ).toEqual({
      method: 'POST',
      path: '/guardar',
      body: { borrar: true, borrado: 2 },
    });
    expect(operacionEstudio(librillo, { op: 'borrar' })).toBeNull();
    expect(
      operacionEstudio(librillo, { op: 'borrar', borrado: -1 }),
    ).toBeNull();
    expect(operacionEstudio(psico, { op: 'borrar', borrado: 2 })).toBeNull();
  });

  it('limita los retos al documento de la sesión y conserva su contrato', () => {
    expect(
      operacionEstudio(librillo, {
        op: 'retos',
        accion: 'compartido',
        alias: 'ana.r',
        doc: 99,
      }),
    ).toEqual({
      method: 'GET',
      path: '/retos',
      params: { compartido: 'ana.r' },
    });
    expect(
      operacionEstudio(librillo, {
        op: 'retos',
        accion: 'compartir',
        payload: { alias: 'ana.r', at: 123, j: '{"qs":[]}', usuarioId: 99 },
      }),
    ).toEqual({
      method: 'POST',
      path: '/retos',
      params: { compartir: '1' },
      body: { alias: 'ana.r', at: 123, j: '{"qs":[]}' },
    });
    expect(
      operacionEstudio(librillo, {
        op: 'retos',
        accion: 'reto',
        alias: 'ana.r',
        payload: {
          alias: 'luis.p',
          n: 12,
          a: 10,
          e: 1,
          b: 1,
          nota: 8.06,
          at: 123,
        },
      }),
    ).toEqual({
      method: 'POST',
      path: '/retos',
      params: { reto: 'ana.r' },
      body: { alias: 'luis.p', n: 12, a: 10, e: 1, b: 1, nota: 8.06, at: 123 },
    });
    expect(
      operacionEstudio(librillo, {
        op: 'retos',
        accion: 'ranking',
        alias: 'ana.r',
      }),
    ).toEqual({
      method: 'GET',
      path: '/retos',
      params: { ranking: 'ana.r' },
    });
    expect(
      operacionEstudio(librillo, {
        op: 'retos',
        accion: 'ranking',
        alias: '../otro',
      }),
    ).toBeNull();
    expect(
      operacionEstudio(librillo, {
        op: 'retos',
        accion: 'reto',
        alias: 'ana.r',
        payload: { alias: 'luis.p', n: 12, a: 15, e: 1, b: 1, nota: 8.06 },
      }),
    ).toBeNull();
    expect(
      operacionEstudio(psico, {
        op: 'retos',
        accion: 'ranking',
        alias: 'ana.r',
      }),
    ).toBeNull();
  });
});
