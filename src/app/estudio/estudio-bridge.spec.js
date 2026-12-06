const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const script = readFileSync(join(__dirname, "estudio-bridge.frame"), "utf8");

function cargarPuente() {
  const padre = { postMessage: jest.fn() };
  const origin = "http://127.0.0.1:4533";
  const instance = "estudio-qa";
  const estilo = { setProperty: jest.fn() };
  const dataset = {};
  const documento = {
    documentElement: { dataset },
    getElementById: () => ({ sheet: { cssRules: [{ style: estilo }] } }),
  };
  const CSS = { supports: (_, valor) => /^#[0-9a-f]{6}$/.test(valor) };
  const escuchar = jest.fn();
  const iniciar = new Function(
    "document",
    "parent",
    "CSS",
    "addEventListener",
    script + "\nreturn iniciarPuenteEstudio;",
  )(documento, padre, CSS, escuchar);
  iniciar({
    origin,
    instance,
    drafts: {},
    apariencia: { tema: "light", colores: { "--campus-fondo": "#ffffff" } },
  });
  const recibir = escuchar.mock.calls[0][1];
  const actualizar = (datos = {}, mensaje = {}) =>
    recibir({
      source: padre,
      origin,
      ...mensaje,
      data: {
        type: "appearance",
        instance,
        apariencia: {
          tema: "dark",
          colores: { "--campus-fondo": "#14171d", "--otro": "#bbbbbb" },
        },
        ...datos,
      },
    });
  return { padre, origin, instance, estilo, dataset, actualizar };
}

describe("Apariencia del puente de estudio", () => {
  it("aplica el tema inicial y actualiza los colores conocidos en la misma instancia", () => {
    const { padre, origin, instance, estilo, dataset, actualizar } =
      cargarPuente();
    expect(dataset.campusTheme).toBe("light");
    expect(estilo.setProperty).toHaveBeenLastCalledWith(
      "--campus-fondo",
      "#ffffff",
    );
    expect(padre.postMessage).toHaveBeenCalledWith(
      { instance, type: "appearance-ready" },
      origin,
    );
    actualizar();
    expect(dataset.campusTheme).toBe("dark");
    expect(estilo.setProperty.mock.calls).toEqual([
      ["--campus-fondo", "#ffffff"],
      ["--campus-fondo", "#14171d"],
    ]);
  });

  it("descarta mensajes de otro origen, otro emisor, otra instancia o con un tema inválido", () => {
    const { estilo, dataset, actualizar } = cargarPuente();
    actualizar({}, { origin: "null" });
    actualizar({}, { source: {} });
    actualizar({ instance: "otro-visor" });
    actualizar({ apariencia: { tema: "system" } });
    actualizar({ apariencia: { tema: "dark" } });
    actualizar({
      apariencia: { tema: "dark", colores: { "--campus-fondo": "sin color" } },
    });
    expect(dataset.campusTheme).toBe("light");
    expect(estilo.setProperty).toHaveBeenCalledTimes(1);
  });
});
