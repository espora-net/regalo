import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ErrorSorteo, baraja, enteroAleatorio, esAsignacionValida, esPosible, sortea } from "../../../web/js/sorteo.js";

const personas = (n) => Array.from({ length: n }, (_, i) => `p${i}`);

function compruebaDerangement(ids, asignacion, exclusiones = []) {
  assert.equal(asignacion.size, ids.length);
  const receptores = [...asignacion.values()];
  assert.deepEqual([...receptores].sort(), [...ids].sort(), "tiene que ser una permutación");
  for (const [donante, receptor] of asignacion) assert.notEqual(donante, receptor, "nadie se regala a sí mismo");
  for (const [a, b] of exclusiones) {
    assert.notEqual(asignacion.get(a), b, `${a} no puede regalar a ${b}`);
    assert.notEqual(asignacion.get(b), a, `${b} no puede regalar a ${a}`);
  }
  assert.ok(esAsignacionValida(ids, asignacion, exclusiones));
}

describe("azar", () => {
  it("enteroAleatorio queda dentro del rango y sale todo", () => {
    const vistos = new Set();
    for (let i = 0; i < 2000; i++) {
      const x = enteroAleatorio(7);
      assert.ok(Number.isInteger(x) && x >= 0 && x < 7);
      vistos.add(x);
    }
    assert.equal(vistos.size, 7);
    assert.throws(() => enteroAleatorio(0), RangeError);
  });

  it("baraja devuelve una permutación sin tocar la original", () => {
    const original = personas(10);
    const copia = baraja(original);
    assert.deepEqual(original, personas(10));
    assert.deepEqual([...copia].sort(), [...original].sort());
  });
});

describe("sorteo", () => {
  it("da una permutación sin puntos fijos para 3 a 40 personas", () => {
    for (let n = 3; n <= 40; n++) {
      const ids = personas(n);
      for (let vez = 0; vez < 25; vez++) compruebaDerangement(ids, sortea(ids));
    }
  });

  it("respeta las exclusiones en los dos sentidos en muchas tiradas", () => {
    const ids = personas(10);
    const exclusiones = [
      ["p0", "p1"],
      ["p2", "p3"],
      ["p4", "p5"],
      ["p6", "p7"],
      ["p0", "p2"],
    ];
    for (let vez = 0; vez < 2000; vez++) compruebaDerangement(ids, sortea(ids, exclusiones), exclusiones);
  });

  it("resuelve casos muy apretados (el retroceso con comprobación de emparejamiento)", () => {
    // 6 personas en 3 parejas excluidas entre sí, y además p0 solo puede regalar a p2.
    const ids = personas(6);
    const exclusiones = [
      ["p0", "p1"],
      ["p2", "p3"],
      ["p4", "p5"],
      ["p0", "p3"],
      ["p0", "p4"],
      ["p0", "p5"],
    ];
    for (let vez = 0; vez < 300; vez++) {
      const asignacion = sortea(ids, exclusiones, { intentos: 0 });
      compruebaDerangement(ids, asignacion, exclusiones);
      assert.equal(asignacion.get("p0"), "p2");
    }
  });

  it("reparte de forma uniforme entre las 9 asignaciones posibles de 4 personas", () => {
    const cuentas = new Map();
    const tiradas = 9000;
    for (let vez = 0; vez < tiradas; vez++) {
      const clave = [...sortea(personas(4)).values()].join(",");
      cuentas.set(clave, (cuentas.get(clave) ?? 0) + 1);
    }
    assert.equal(cuentas.size, 9);
    for (const veces of cuentas.values()) assert.ok(veces > 800 && veces < 1200, `reparto desigual: ${veces}`);
  });

  it("pide al menos 3 personas", () => {
    assert.throws(() => sortea(personas(2)), (err) => err instanceof ErrorSorteo && err.codigo === "pocos" && /al menos 3/.test(err.message));
    assert.throws(() => sortea([]), ErrorSorteo);
  });

  it("detecta los casos imposibles con un mensaje claro", () => {
    // Con 3 personas, excluir a p0 y p1 obliga a los dos a regalar a p2.
    assert.throws(
      () => sortea(personas(3), [["p0", "p1"]]),
      (err) => err instanceof ErrorSorteo && err.codigo === "imposible" && /exclusiones/.test(err.message),
    );
    assert.equal(esPosible(personas(3), [["p0", "p1"]]), false);
    // Alguien excluido con todo el mundo.
    const nombres = new Map([["p0", "Ana"]]);
    assert.throws(
      () => sortea(personas(4), [["p0", "p1"], ["p0", "p2"], ["p0", "p3"]], { nombres }),
      (err) => err instanceof ErrorSorteo && err.message.includes("Ana no puede regalar a nadie"),
    );
    // Hall: p0, p1 y p2 solo pueden regalar a p3 y p4.
    const ids = personas(5);
    const imposible = [["p0", "p1"], ["p0", "p2"], ["p1", "p2"]];
    assert.equal(esPosible(ids, imposible), false);
    assert.throws(() => sortea(ids, imposible), ErrorSorteo);
    assert.equal(esPosible(personas(4), [["p0", "p1"], ["p2", "p3"]]), true);
  });

  it("rechaza datos mal formados", () => {
    assert.throws(() => sortea(["a", "a", "b"]), TypeError);
    assert.throws(() => sortea(personas(3), [["p0", "p0"]]), TypeError);
    assert.throws(() => sortea(personas(3), [["p0", "nadie"]]), TypeError);
  });

  it("esAsignacionValida detecta asignaciones malas", () => {
    const ids = personas(3);
    assert.equal(esAsignacionValida(ids, { p0: "p1", p1: "p2", p2: "p0" }), true);
    assert.equal(esAsignacionValida(ids, { p0: "p0", p1: "p2", p2: "p1" }), false);
    assert.equal(esAsignacionValida(ids, { p0: "p1", p1: "p0", p2: "p1" }), false);
    assert.equal(esAsignacionValida(ids, { p0: "p1", p1: "p2", p2: "p0" }, [["p0", "p1"]]), false);
  });
});
