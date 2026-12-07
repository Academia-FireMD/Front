const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const script = readFileSync(join(__dirname, "estudio-bridge.frame"), "utf8");

function cargarPuente(config = {}) {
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
  const puente = iniciar({
    origin,
    instance,
    drafts: {},
    apariencia: { tema: "light", colores: { "--campus-fondo": "#ffffff" } },
    ...config,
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
  return { padre, origin, instance, estilo, dataset, actualizar, puente };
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

describe("Controles R12 de navegación y apariencia", () => {
  it("emite solo acciones conocidas y permite PDF únicamente si fue habilitado", () => {
    const { padre, origin, instance, puente, dataset } = cargarPuente({
      edition: "R12",
      preview: true,
      apariencia: {
        tema: "light",
        preferencia: "system",
        colores: { "--campus-fondo": "#ffffff" },
      },
    });
    expect(dataset.campusPreference).toBe("system");
    padre.postMessage.mockClear();
    puente.navegacionR12("volver");
    puente.navegacionR12("pdf");
    puente.navegacionR12("otra");
    puente.aparienciaR12("dark");
    puente.aparienciaR12("auto");
    expect(padre.postMessage.mock.calls).toEqual([
      [{ instance, type: "r12-navegacion", accion: "volver" }, origin],
      [{ instance, type: "r12-apariencia", preferencia: "dark" }, origin],
    ]);
    const conPDF = cargarPuente({ edition: "R12", pdfOriginal: true });
    conPDF.puente.navegacionR12("pdf");
    expect(conPDF.padre.postMessage).toHaveBeenLastCalledWith(
      { instance, type: "r12-navegacion", accion: "pdf" },
      origin,
    );
  });
  it("no expone acciones R12 en otros motores", () => {
    const { padre, puente } = cargarPuente({
      edition: "R07",
      pdfOriginal: true,
    });
    padre.postMessage.mockClear();
    puente.navegacionR12("volver");
    puente.navegacionR12("pdf");
    puente.aparienciaR12("dark");
    expect(padre.postMessage).not.toHaveBeenCalled();
  });
});

describe("Páginas PDF en marco opaco", () => {
  it("permite sólo una lectura de página PDF en previa administrativa", async () => {
    const { padre, puente, instance, actualizar } = cargarPuente({
      edition: "R12", formato: "pdf", versionMotor: 2, preview: true,
    });
    const args = {op: "pdf-pagina", pagina: 1, escala: 1, rotacion: 0};
    await expect(puente.capacidadR12({op: "pdf-cuaderno"})).rejects.toThrow("unavailable");
    await expect(puente.capacidadR12({op: "pdf-editar-item", id: "abc"})).rejects.toThrow("unavailable");
    const peticion = puente.capacidadR12(args);
    expect(padre.postMessage).toHaveBeenLastCalledWith(
      {instance, versionMotor: 2, type: "capability", id: 1, args},
      "http://127.0.0.1:4533",
    );
    const imagen = new Blob(["imagen fake"], {type: "image/png"});
    const result = {pagina: 1, revision: "a".repeat(64), imagen, textos: []};
    // Un reply de otra instancia no puede resolver la solicitud.
    actualizar({type: "reply", id: 1, status: 200, result, instance: "otro", versionMotor: 2});
    actualizar({type: "reply", id: 1, status: 200, result, versionMotor: 1});
    actualizar({type: "reply", id: 1, status: 200, result, versionMotor: 2});
    expect(await peticion).toBe(result);
  });
});
