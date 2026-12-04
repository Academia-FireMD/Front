const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const script = readFileSync(join(__dirname, "librillo-r12.frame"), "utf8");
const conectar = new Function(script + "\nreturn conectarLibrilloR12;")();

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
