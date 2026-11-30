import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { IDIOMAS, T, idiomaInicial, t, textoDeError } from "../../../web/js/idioma.js";
import { ErrorDatos, GRUPOS, nombrePersona } from "../../../web/js/normaliza.js";
import { TEMAS } from "../../../web/js/tema.js";
import { TEXTOS } from "../../../web/js/textos.js";

const RAIZ = fileURLToPath(new URL("../../../", import.meta.url));
const WEB = join(RAIZ, "web");

const ficheros = (dir, extension) =>
  readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    return statSync(ruta).isDirectory() ? ficheros(ruta, extension) : ruta.endsWith(extension) ? [ruta] : [];
  });
const parametros = (valor) =>
  [...new Set([valor].flat().flatMap((v) => (typeof v === "object" ? Object.values(v) : [v])).flatMap((v) => [...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1])))].sort();

// Claves que se construyen en tiempo de ejecución (`error.${codigo}`, `campo.${campo}`, `inicio.paso${n}…`, las que
// cambian según el grupo del sorteo y las de los temas). Las de grupo y tema se comprueban aparte, una por una.
const SEGUN_GRUPO = ["grupo.{g}", "grupo.{g}.detalle", "crear.nombre_ejemplo.{g}", "crear.mensaje.{g}", "crear.hecho_entrada.{g}", "crear.inv_texto.{g}", "org.invitacion_texto.{g}", "inv.apuntarse_texto.{g}"];
const SEGUN_TEMA = ["tema.{t}", "tema.{t}.detalle"];
const DINAMICAS = new RegExp(
  `^(error\\.|campo\\.|inicio\\.paso\\d\\.|tema\\.grito\\.|${[...SEGUN_GRUPO, ...SEGUN_TEMA].map((k) => k.replace(/\./g, "\\.").replace(/\{[gt]\}/, "[a-z]+")).join("$|")}$)`,
);

describe("diccionario de textos", () => {
  it("tiene castellano e inglés", () => {
    assert.deepEqual(Object.keys(TEXTOS).sort(), [...IDIOMAS].sort());
  });

  it("es y en tienen exactamente las mismas claves", () => {
    const es = Object.keys(TEXTOS.es).sort();
    const en = Object.keys(TEXTOS.en).sort();
    assert.deepEqual(
      es.filter((k) => !en.includes(k)),
      [],
      "faltan en inglés",
    );
    assert.deepEqual(
      en.filter((k) => !es.includes(k)),
      [],
      "faltan en castellano",
    );
  });

  it("cada clave usa los mismos parámetros {así} en los dos idiomas y no hay textos vacíos", () => {
    for (const clave of Object.keys(TEXTOS.es)) {
      for (const lengua of IDIOMAS) {
        const valor = TEXTOS[lengua][clave];
        const textos = typeof valor === "object" ? Object.values(valor) : [valor];
        for (const texto of textos) assert.ok(typeof texto === "string" && texto.trim(), `${lengua} ${clave} vacío`);
      }
      assert.deepEqual(parametros(TEXTOS.en[clave]), parametros(TEXTOS.es[clave]), `parámetros distintos en ${clave}`);
    }
  });

  it("los plurales tienen formas one y other (con {n}) en los dos idiomas", () => {
    for (const clave of Object.keys(TEXTOS.es)) {
      const es = TEXTOS.es[clave];
      const en = TEXTOS.en[clave];
      assert.equal(typeof es, typeof en, `${clave}: uno es plural y el otro no`);
      if (typeof es !== "object") continue;
      for (const valor of [es, en]) {
        assert.deepEqual(Object.keys(valor).sort(), ["one", "other"], clave);
        assert.ok(valor.other.includes("{n}"), `${clave}: «other» sin {n}`);
      }
    }
  });

  it("todas las claves que usa la web existen, y no sobran claves sin usar", () => {
    const usadas = new Set();
    for (const ruta of ficheros(join(WEB, "js"), ".js")) {
      for (const m of readFileSync(ruta, "utf8").matchAll(/\b[Tt]\(\s*"([a-z0-9_.]+)"/g)) usadas.add(m[1]);
    }
    const html = readFileSync(join(WEB, "index.html"), "utf8");
    for (const m of html.matchAll(/data-t="([^"]+)"/g)) usadas.add(m[1]);
    for (const m of html.matchAll(/data-t-atributos="([^"]+)"/g)) {
      for (const par of m[1].split(";")) usadas.add(par.split(":")[1].trim());
    }
    usadas.delete("clave"); // ejemplo en un comentario de dom.js
    const faltan = [...usadas].filter((k) => !(k in TEXTOS.es));
    assert.deepEqual(faltan, [], "claves usadas que no están en textos.js");
    const sobran = Object.keys(TEXTOS.es).filter((k) => !usadas.has(k) && !DINAMICAS.test(k));
    assert.deepEqual(sobran, [], "claves de textos.js que no usa nadie");
  });

  it("cada grupo y cada tema tienen todos sus textos (y no hay de grupos o temas que no existen)", () => {
    const esperadas = [
      ...GRUPOS.flatMap((g) => SEGUN_GRUPO.map((k) => k.replace("{g}", g))),
      ...TEMAS.flatMap((tema) => SEGUN_TEMA.map((k) => k.replace("{t}", tema))),
      ...TEMAS.filter((tema) => tema !== "espora").map((tema) => `tema.grito.${tema}`),
    ];
    assert.deepEqual(esperadas.filter((k) => !(k in TEXTOS.es)), []);
    const patrones = SEGUN_GRUPO.map((k) => [new RegExp(`^${k.replace(/\./g, "\\.").replace("{g}", "([a-z]+)")}$`), GRUPOS]);
    patrones.push([/^tema\.grito\.([a-z]+)$/, TEMAS]);
    const sobran = Object.keys(TEXTOS.es).filter((k) => patrones.some(([re, validos]) => re.test(k) && !validos.includes(re.exec(k)[1])));
    assert.deepEqual(sobran, []);
    // tema-inicial.js (sin módulos) repite la lista de temas: tiene que ser la misma.
    const inicial = readFileSync(join(WEB, "js", "tema-inicial.js"), "utf8");
    assert.match(inicial, new RegExp(`var temas = ${JSON.stringify(TEMAS).replace(/[[\]]/g, "\\$&").replace(/,/g, ", ")};`));
  });

  it("hay texto para cada código de error de la API y de los módulos comunes", () => {
    const codigos = new Set(["red", "tiempo", "servidor", "desconocido", "imposible_nombre"]);
    const fuentes = [...ficheros(join(RAIZ, "api", "src"), ".js"), join(WEB, "js", "normaliza.js"), join(WEB, "js", "sorteo.js")];
    for (const ruta of fuentes) {
      const codigo = readFileSync(ruta, "utf8");
      for (const m of codigo.matchAll(/codigo:\s*"(\w+)"/g)) codigos.add(m[1]);
      for (const m of codigo.matchAll(/new Error(?:Datos|Sorteo)\(\s*(?:`[^`]*`|"[^"]*")\s*,\s*"(\w+)"/g)) codigos.add(m[1]);
    }
    assert.ok(codigos.size > 25, `se esperaban más códigos (${codigos.size})`);
    const faltan = [...codigos].filter((c) => !(`error.${c}` in TEXTOS.es));
    assert.deepEqual(faltan, [], "códigos de error sin texto");
  });

  it("la portada de cada idioma está en su idioma", () => {
    assert.equal(t("inicio.crear", {}, "es"), "Crear un sorteo");
    assert.equal(t("inicio.crear", {}, "en"), "Create a draw");
  });
});

describe("t()", () => {
  it("rellena parámetros y elige singular o plural según n", () => {
    assert.equal(t("org.n_ideas", { n: 1 }, "es"), "1 idea");
    assert.equal(t("org.n_ideas", { n: 3 }, "es"), "3 ideas");
    assert.equal(t("org.n_ideas", { n: 0 }, "en"), "0 ideas");
    assert.equal(t("org.faltan", { n: 1 }, "en"), "You need 1 more person to make the draw.");
    assert.equal(t("part.hola", { nombre: "Ana" }, "en"), "Hello, Ana.");
  });

  it("acepta parámetros que son a su vez textos marcados o funciones", () => {
    assert.equal(t("error.vacio", { campo: T("campo.nombre") }, "en"), "The name can’t be empty.");
    assert.equal(t("error.vacio", { campo: () => "X" }, "es"), "X no puede estar vacío.");
  });

  it("si no existe la clave devuelve la propia clave", () => {
    assert.equal(t("no.existe", {}, "en"), "no.existe");
  });
});

describe("idiomaInicial", () => {
  it("castellano por defecto, inglés si el navegador lo prefiere, y manda lo elegido a mano", () => {
    assert.equal(idiomaInicial({}), "es");
    assert.equal(idiomaInicial({ navegador: "es-ES" }), "es");
    assert.equal(idiomaInicial({ navegador: "fr-FR" }), "es");
    assert.equal(idiomaInicial({ navegador: "en-US" }), "en");
    assert.equal(idiomaInicial({ navegador: "EN" }), "en");
    assert.equal(idiomaInicial({ guardado: "es", navegador: "en-GB" }), "es");
    assert.equal(idiomaInicial({ guardado: "en", navegador: "es-ES" }), "en");
    assert.equal(idiomaInicial({ guardado: "de", navegador: "en-GB" }), "en");
  });
});

describe("textoDeError", () => {
  it("traduce los errores de validación con su campo y sus límites", () => {
    let error;
    try {
      nombrePersona("   ");
    } catch (err) {
      error = err;
    }
    assert.ok(error instanceof ErrorDatos);
    assert.equal(textoDeError(error), "El nombre no puede estar vacío.");
  });

  it("traduce los errores de la API por su código y cae en uno genérico si no lo conoce", () => {
    assert.equal(textoDeError({ estado: 409, codigo: "repetido", datos: { codigo: "repetido", nombre: "Ana" } }).includes("«Ana»"), true);
    assert.equal(textoDeError({ estado: 409, codigo: "imposible", datos: { nombre: "Luis" } }).startsWith("Con estas exclusiones, Luis"), true);
    assert.equal(textoDeError({ estado: 502, datos: {} }), t("error.servidor", { estado: 502 }));
    assert.equal(textoDeError({ estado: 400, codigo: "nuevo", datos: { error: "Mensaje del servidor." } }), "Mensaje del servidor.");
  });
});
