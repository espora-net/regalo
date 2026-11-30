import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ErrorDatos,
  LIMITES,
  claveNombre,
  fecha,
  grupo,
  ideas,
  limpia,
  mensaje,
  nombreEvento,
  nombrePersona,
  presupuesto,
} from "../../../web/js/normaliza.js";

describe("limpia", () => {
  it("normaliza a NFC, quita controles y recorta espacios", () => {
    assert.equal(limpia("  Jose\u0301  Luis \n"), "José Luis");
    assert.equal(limpia("Ana\u0000\u0007\u202eB"), "AnaB");
    assert.equal(limpia("a\tb\nc"), "a b c");
    assert.equal(limpia(undefined), "");
    assert.equal(limpia(null), "");
  });

  it("en varias líneas conserva los saltos pero no más de una línea en blanco", () => {
    assert.equal(limpia("Hola\r\n\r\n\r\n\r\nadiós  \u0001", { multilinea: true }), "Hola\n\nadiós");
  });

  it("conserva los emojis compuestos", () => {
    const familia = "👨‍👩‍👧";
    assert.equal(limpia(familia), familia);
  });

  it("rechaza lo que no es texto", () => {
    assert.throws(() => limpia(42), ErrorDatos);
    assert.throws(() => limpia({}), ErrorDatos);
  });
});

describe("campos", () => {
  it("nombre de persona: obligatorio y 40 caracteres como mucho", () => {
    assert.equal(nombrePersona("  Ana "), "Ana");
    assert.throws(() => nombrePersona("   "), /no puede estar vacío/);
    assert.throws(() => nombrePersona(undefined), ErrorDatos);
    assert.equal(nombrePersona("a".repeat(LIMITES.nombre)), "a".repeat(40));
    assert.throws(() => nombrePersona("a".repeat(41)), /como mucho 40/);
    // Código y parámetros para traducir el mensaje en la web.
    assert.throws(() => nombrePersona("a".repeat(41)), { codigo: "largo", datos: { campo: "nombre", max: 40 } });
    assert.throws(() => nombreEvento(" "), { codigo: "vacio", datos: { campo: "evento" } });
    // Se cuentan caracteres, no unidades UTF-16: 40 emojis valen.
    assert.equal([...nombrePersona("🎁".repeat(40))].length, 40);
  });

  it("evento, presupuesto y mensaje", () => {
    assert.throws(() => nombreEvento(""), /nombre del sorteo/);
    assert.throws(() => nombreEvento("x".repeat(81)), /80/);
    assert.equal(presupuesto(""), null);
    assert.equal(presupuesto(" unos 30 € "), "unos 30 €");
    assert.throws(() => presupuesto("x".repeat(41)), /40/);
    assert.equal(mensaje("Línea 1\nLínea 2"), "Línea 1\nLínea 2");
    assert.throws(() => mensaje("x".repeat(501)), /500/);
  });

  it("grupo: familia por defecto, y solo familia, amigos o trabajo", () => {
    assert.equal(grupo(undefined), "familia");
    assert.equal(grupo(""), "familia");
    assert.equal(grupo("amigos"), "amigos");
    assert.equal(grupo("trabajo"), "trabajo");
    assert.throws(() => grupo("vecinos"), (err) => err instanceof ErrorDatos && err.codigo === "grupo");
    assert.throws(() => grupo(["trabajo"]), (err) => err.codigo === "grupo");
  });

  it("clave de nombre sin tildes, mayúsculas ni espacios de más", () => {
    assert.equal(claveNombre("José  Luis"), claveNombre("jose luis"));
    assert.equal(claveNombre("ÁNGELA"), claveNombre("angela"));
    assert.equal(claveNombre("Begoña"), "begona");
    assert.notEqual(claveNombre("Ana"), claveNombre("Ana B."));
  });
});

describe("ideas", () => {
  it("acepta lista o texto con una por línea y quita vacías", () => {
    assert.deepEqual(ideas(["  libro ", "", "  "]), ["libro"]);
    assert.deepEqual(ideas("libro\n\nbufanda\r\n"), ["libro", "bufanda"]);
    assert.deepEqual(ideas(undefined), []);
  });

  it("límites: 12 ideas de 300 caracteres", () => {
    assert.equal(ideas(Array(12).fill("x")).length, 12);
    assert.throws(() => ideas(Array(13).fill("x")), /como mucho 12/);
    assert.throws(() => ideas(["x".repeat(301)]), /300/);
    assert.throws(() => ideas({ a: 1 }), ErrorDatos);
    assert.throws(() => ideas([1]), ErrorDatos);
  });
});

describe("fecha", () => {
  const hoy = new Date("2026-11-28T10:00:00Z");
  it("acepta fechas válidas cercanas", () => {
    assert.equal(fecha("2026-12-24", hoy), "2026-12-24");
    assert.equal(fecha("", hoy), null);
    assert.equal(fecha(null, hoy), null);
  });
  it("rechaza fechas imposibles, mal escritas, muy pasadas o muy lejanas", () => {
    assert.throws(() => fecha("2026-02-30", hoy), /no es válida/);
    assert.throws(() => fecha("24/12/2026", hoy), /no es válida/);
    assert.throws(() => fecha("2026-10-01", hoy), /ya ha pasado/);
    assert.throws(() => fecha("2028-01-01", hoy), /un año vista/);
  });
});
