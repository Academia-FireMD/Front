const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { TextEncoder } = require("node:util");

const script = readFileSync(join(__dirname, "librillo-r12.frame"), "utf8");
const conectar = new Function(
  "TextEncoder",
  script + "\nreturn conectarLibrilloR12;",
)(TextEncoder);

test("adopta la generación remota si difiere, sin quitar la cerca de una revisión ya actualizada", async () => {
  const puente = {
    status: jest.fn(),
    rawKeys: () => [],
    read: jest.fn().mockReturnValue({ borrado: 2, contenido: "rev-nueva" }),
    request: jest.fn().mockResolvedValue({ borrado: 2, partes: {} }),
    adoptR12: jest.fn().mockResolvedValue(undefined),
  };
  const config = conectar(puente);
  await config.indice();
  expect(puente.adoptR12).not.toHaveBeenCalled();
  puente.request.mockResolvedValue({ borrado: 3, partes: {} });
  await config.indice();
  expect(puente.adoptR12).toHaveBeenCalledWith(3);
});

test("el adaptador envía las cinco operaciones sociales sin identidad ni documento", async () => {
  const request = jest.fn(async ({ accion }) =>
    accion === "compartido"
      ? { compartido: { at: 4, j: '{"qs":[{"q":"x"}]}' } }
      : accion === "ranking"
        ? { ranking: [{ alias: "ana.r", nota: 8 }] }
        : { ok: true },
  );
  const config = conectar({ request });
  await config.social.pub({ a: "ana.r", at: 3, qs: [{ q: "x" }] });
  expect(request).toHaveBeenLastCalledWith({
    op: "retos",
    accion: "compartir",
    alias: null,
    payload: { alias: "ana.r", at: 3, j: '{"qs":[{"q":"x"}]}' },
  });
  await config.social.unpub("ana.r");
  expect(request.mock.lastCall[0].payload).toMatchObject({
    alias: "ana.r",
    j: null,
  });
  expect(await config.social.get("ana.r")).toEqual({
    a: "ana.r",
    at: 4,
    qs: [{ q: "x" }],
  });
  await config.social.res("ana.r", {
    alias: "luis.p",
    n: 1,
    a: 1,
    e: 0,
    b: 0,
    nota: 10,
  });
  expect(request.mock.lastCall[0]).toMatchObject({
    op: "retos",
    accion: "reto",
    alias: "ana.r",
  });
  expect(await config.social.rank("ana.r")).toEqual([
    { alias: "ana.r", nota: 8 },
  ]);
});

test("una parte sobredimensionada no impide guardar las demás y se trocean los lotes", async () => {
  const enviados = [];
  const puente = {
    status: jest.fn(),
    request: jest.fn(async (args) => {
      enviados.push(args);
      return {
        partes: Object.fromEntries(
          Object.keys(args.payload).map((k) => [k, { ok: true, at: 1 }]),
        ),
      };
    }),
  };
  const config = conectar(puente);
  const valida = '{"n":"' + "á".repeat(650_000) + '"}';
  const exceso = '{"n":"' + "á".repeat(750_000) + '"}';
  expect(Buffer.byteLength(valida)).toBeGreaterThan(1024 * 1024);
  const partes = Object.fromEntries(
    Array.from({ length: 5 }, (_, i) => [
      `notas${i}`,
      { base: 0, at: 1, j: valida },
    ]),
  );
  partes.notas9 = { base: 0, at: 1, j: exceso };
  const respuesta = await config.guardar("ignorado", partes, 2);
  expect(enviados).toHaveLength(2);
  expect(respuesta.notas9).toEqual({ ok: false, big: true });
  for (let i = 0; i < 5; i++)
    expect(respuesta[`notas${i}`]).toEqual({ ok: true, at: 1 });
  expect(enviados.every((x) => !("notas9" in x.payload))).toBe(true);
  expect(enviados.every((x) => x.borrado === 2)).toBe(true);
});

test("un paquete social excesivo devuelve big sin enviar una petición incompleta", async () => {
  const request = jest.fn(async () => ({ ok: true }));
  const config = conectar({ request });
  expect(
    await config.social.pub({
      a: "ana.r",
      at: 1,
      qs: [{ q: "é".repeat(650_000) }],
    }),
  ).toEqual({ ok: true });
  expect(request).toHaveBeenCalledTimes(1);
  expect(
    await config.social.pub({
      a: "ana.r",
      at: 1,
      qs: [{ q: "é".repeat(750_000) }],
    }),
  ).toEqual({ ok: false, big: true });
  expect(request).toHaveBeenCalledTimes(1);
});
