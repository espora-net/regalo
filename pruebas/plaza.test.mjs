import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { ANCHO, estadoDe, proyectar, vegetacionDe, brilloEstrella, interpolarAstro, minutosDe, fechaEnHora } from "../web/estilo/plaza/modelo.js";
import { crearCiguenas, avanzarCiguenas, poseCiguena } from "../web/estilo/plaza/ciguenas.js";
import { pintarDiscoLunar } from "../web/estilo/plaza/luna.js";

const catalogo = JSON.parse(readFileSync(new URL("../web/estilo/plaza/catalogo-estrellas.json", import.meta.url)));
const fecha = (mes, dia = 15) => new Date(`2026-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}T12:00:00Z`);
const avanzar = (bandada, segundos, actividad) => {
  for (let i = 0; i < segundos * 60; i++) avanzarCiguenas(bandada, 1 / 60, actividad);
};

test("la vista sur no convierte el norte ni astros bajo el horizonte en objetos del borde", () => {
  assert.equal(proyectar(90, 30).x, 0);
  assert.equal(proyectar(180, 30).x, ANCHO / 2);
  assert.equal(proyectar(270, 30).x, ANCHO);
  assert.deepEqual(proyectar(450, 30), proyectar(90, 30));
  for (const azimut of [0, 45, 89, 271, 315, 360]) assert.equal(proyectar(azimut, 40), null);
  assert.equal(proyectar(180, -1), null);
  assert.ok(proyectar(180, 60).y < proyectar(180, 20).y);
  assert.throws(() => proyectar(NaN, 30), TypeError);
});

test("la interpolacion cruza el norte por el arco corto, no por el sur", () => {
  const mitad = interpolarAstro({ azimut: 359, altura: 20 }, { azimut: 1, altura: 30 }, 0.5);
  assert.equal(mitad.altura, 25);
  assert.equal(proyectar(mitad.azimut, mitad.altura), null);
  assert.equal(interpolarAstro({ azimut: 179, altura: 20 }, { azimut: 181, altura: 30 }, 0.5).azimut, 180);
});

test("el Sol de Alcala recorre la mitad sur de izquierda a derecha y desaparece de noche", () => {
  const manana = estadoDe(new Date("2026-02-15T09:00:00Z"), catalogo);
  const tarde = estadoDe(new Date("2026-02-15T16:00:00Z"), catalogo);
  const noche = estadoDe(new Date("2026-02-15T23:00:00Z"), catalogo);
  assert.ok(manana.solEnPlano.x < ANCHO / 2);
  assert.ok(tarde.solEnPlano.x > ANCHO / 2);
  assert.equal(noche.solEnPlano, null);
  assert.equal(noche.actividad, false);
  assert.ok(manana.actividad && tarde.actividad);
  assert.ok(noche.estrellas.some((e) => proyectar(e.azimut, e.altura) && brilloEstrella(e, noche) > 0.2));
});

test("ni siquiera Sirio brilla a pleno dia; la Luna y el horizonte atenuan estrellas", () => {
  const estrella = { altura: 45, magnitud: -1.46 };
  const dia = { sol: { altura: 40 }, luna: { altura: -10, fraccionIluminada: 0 } };
  assert.equal(brilloEstrella(estrella, dia), 0);
  const noche = { sol: { altura: -30 }, luna: { altura: -10, fraccionIluminada: 0 } };
  assert.ok(brilloEstrella(estrella, noche) > 0.8);
  assert.equal(brilloEstrella({ ...estrella, altura: -1 }, noche), 0);
  const tenue = { altura: 40, magnitud: 4 };
  const llena = { ...noche, luna: { altura: 70, fraccionIluminada: 1 } };
  assert.ok(brilloEstrella(tenue, llena) < brilloEstrella(tenue, noche));
});

test("la superficie lunar ilumina el lado correcto y no muestra siempre una luna llena", () => {
  const mapa = { width: 4, height: 2, data: new Uint8ClampedArray(4 * 2 * 4).fill(200) };
  const disco = (angulo, fraccion = 0.5) => pintarDiscoLunar(mapa, {
    fraccionIluminada: fraccion, anguloIluminacion: angulo, anguloPolo: 0,
    libracion: { latitud: 0, longitud: 0 },
  }, 1, 40);
  const arriba = (10 * 40 + 20) * 4 + 3, abajo = (30 * 40 + 20) * 4 + 3;
  assert.ok(disco(0)[arriba] > disco(0)[abajo] * 5);
  assert.ok(disco(180)[abajo] > disco(180)[arriba] * 5);
  assert.ok(disco(0, 1)[arriba] > disco(0, 0)[arriba] * 5);
});

test("los platanos brotan, forman copa, cambian de color y pierden hojas gradualmente", () => {
  const invierno = vegetacionDe(fecha(1));
  const brotes = vegetacionDe(fecha(4));
  const verano = vegetacionDe(fecha(7));
  const otono = vegetacionDe(fecha(10, 30));
  assert.equal(invierno.hojas, 0);
  assert.equal(invierno.flores, 0);
  assert.ok(brotes.hojas > 0 && brotes.hojas < verano.hojas);
  assert.ok(verano.hojas > 0.95);
  assert.ok(otono.hojas > 0 && otono.hojas < verano.hojas && otono.otono > 0.8 && otono.caida > 0.5);
  assert.equal(vegetacionDe(fecha(11, 30)).hojas, 0);
  assert.ok(vegetacionDe(fecha(6)).flores > 0.7);
  for (let i = 1; i < 365; i++) {
    const a = vegetacionDe(new Date(Date.UTC(2026, 0, i, 12)));
    const b = vegetacionDe(new Date(Date.UTC(2026, 0, i + 1, 12)));
    assert.ok(Math.abs(a.hojas - b.hojas) < 0.06);
  }
});

test("la fenologia usa el dia de Alcala incluso cuando en UTC aun es el anterior", () => {
  const vegetal = vegetacionDe(new Date("2026-03-31T23:30:00Z"));
  assert.ok(vegetal.dia > 91 && vegetal.dia < 92);
  assert.equal(vegetal.estacion, "primavera");
  assert.equal(vegetacionDe(new Date("2026-12-31T23:30:00Z")).hojas, 0);
});

test("la hora simulada usa el dia de Alcala, en invierno y verano, sin cambiar la fecha original", () => {
  const original = new Date("2026-01-15T23:30:00Z");
  assert.equal(fechaEnHora(original, 720).toISOString(), "2026-01-16T11:00:00.000Z");
  assert.equal(original.toISOString(), "2026-01-15T23:30:00.000Z");
  const verano = new Date("2026-06-30T23:30:00Z");
  assert.equal(fechaEnHora(verano, 0).toISOString(), "2026-06-30T22:00:00.000Z");
  assert.equal(fechaEnHora(verano, 1439).toISOString(), "2026-07-01T21:59:00.000Z");
  assert.equal(minutosDe(fechaEnHora(verano, 720)), 720);
  for (const minutos of [-1, 1440, NaN, 2.5]) assert.throws(() => fechaEnHora(original, minutos), RangeError);
});

test("los cambios de hora resuelven el hueco de primavera y la primera hora repetida de otono", () => {
  const primavera = fechaEnHora(new Date("2026-03-29T12:00:00Z"), 150);
  assert.equal(primavera.toISOString(), "2026-03-29T01:30:00.000Z");
  assert.equal(minutosDe(primavera), 210);
  assert.equal(fechaEnHora(new Date("2026-10-25T12:00:00Z"), 150).toISOString(), "2026-10-25T00:30:00.000Z");
});

test("los vuelos son individuales, separados por descansos y acotados durante media hora", () => {
  const bandada = crearCiguenas(true);
  assert.ok(bandada.aves.every((a) => a.estado === "posada"));
  let volaba = false, aterrizaje = 0, vuelos = 0, tiempoEnAire = 0;
  for (let i = 0; i < 1800 * 30; i++) {
    avanzarCiguenas(bandada, 1 / 30, true);
    const volando = bandada.aves.filter((a) => ["vuelo", "despegue", "regreso"].includes(a.estado));
    assert.ok(volando.length <= 1);
    if (volando.length) {
      tiempoEnAire += 1 / 30;
      if (!volaba) {
        assert.ok(bandada.tiempo - aterrizaje >= 120 - 1 / 30);
        vuelos++;
        assert.notEqual(poseCiguena(volando[0], 3).ala, poseCiguena(volando[0], 3.2).ala);
      }
    } else if (volaba) aterrizaje = bandada.tiempo;
    volaba = volando.length > 0;
    for (const a of bandada.aves) {
      assert.ok(Number.isFinite(a.x + a.y + a.z + a.rumbo));
      assert.ok(a.x > -30 && a.x < ANCHO + 30 && a.y > 60 && a.y < 450);
    }
  }
  assert.ok(vuelos >= 5 && vuelos <= 12, `${vuelos} vuelos en media hora`);
  assert.ok(tiempoEnAire < 1800 * 0.35);
});

test("en el nido miran, se acicalan y se estiran sin mover el apoyo; dormidas cesan esos gestos", () => {
  const bandada = crearCiguenas(true), ave = bandada.aves[0];
  const apoyo = [ave.x, ave.y, ave.z];
  const poses = Array.from({ length: 42 }, (_, t) => poseCiguena(ave, t));
  assert.ok(poses.some((p) => p.acicalar > 0.9));
  assert.ok(poses.some((p) => p.estirar > 0.9));
  assert.ok(Math.max(...poses.map((p) => p.mirar)) - Math.min(...poses.map((p) => p.mirar)) > 2);
  avanzar(bandada, 60, true);
  assert.ok(bandada.aves.every((a) => a.estado === "posada"));
  assert.deepEqual([ave.x, ave.y, ave.z], apoyo);
  const dormida = crearCiguenas(false).aves[0];
  for (let t = 0; t < 42; t++) {
    const p = poseCiguena(dormida, t);
    assert.equal(p.acicalar, 0); assert.equal(p.estirar, 0); assert.equal(Math.abs(p.balanceo), 0);
  }
});

test("al anochecer vuelven sin teletransportarse, duermen y vuelven a salir al amanecer", () => {
  const bandada = crearCiguenas(true);
  for (let i = 0; i < 300 && !bandada.aves.some((a) => a.estado === "vuelo"); i++) avanzar(bandada, 1, true);
  assert.ok(bandada.aves.some((a) => a.estado === "vuelo"));
  const antes = bandada.aves.map((a) => ({ ...a }));
  avanzarCiguenas(bandada, 1 / 60, false);
  for (const [i, ave] of bandada.aves.entries()) {
    assert.ok(Math.hypot(ave.x - antes[i].x, ave.y - antes[i].y) < 3);
  }
  assert.ok(bandada.aves.some((a) => a.estado === "regreso"));
  assert.ok(bandada.aves.filter((a) => a.estado === "regreso").every((a) => a.suenio < 0.1));
  avanzar(bandada, 45, false);
  assert.ok(bandada.aves.every((a) => a.estado === "dormida" && a.suenio > 0.99));
  const dormidas = bandada.aves.map((a) => [a.x, a.y, a.z]);
  avanzar(bandada, 10, false);
  assert.deepEqual(bandada.aves.map((a) => [a.x, a.y, a.z]), dormidas);
  avanzar(bandada, 14, true);
  assert.ok(bandada.aves.every((a) => a.estado === "posada"));
  assert.ok(bandada.aves.every((a) => a.suenio < 0.01));
  for (let i = 0; i < 300 && bandada.aves.every((a) => a.estado === "posada"); i++) avanzar(bandada, 1, true);
  assert.ok(bandada.aves.some((a) => a.estado === "despegue" || a.estado === "vuelo"));
});

test("al abrir de noche todas descansan ya en su nido; los pasos invalidos se rechazan", () => {
  const bandada = crearCiguenas(false);
  assert.ok(bandada.aves.every((a) => a.estado === "dormida" && poseCiguena(a, 0).plegado === 1));
  assert.throws(() => avanzarCiguenas(bandada, 1, true), RangeError);
  assert.throws(() => avanzarCiguenas(bandada, NaN, true), RangeError);
});
