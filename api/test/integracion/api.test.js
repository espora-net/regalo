import { createScheduledController } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker, { atiende } from "../../src/index.js";
import { abreAsignacion, abrePrivada, nuevoToken, preparaParticipante } from "../../../web/js/cripto.js";
import { esAsignacionValida } from "../../../web/js/sorteo.js";

const BASE = "https://regalo-api.prueba";
const ORIGEN = "https://regalo.espora.net";
const CLAVE = "clave-de-prueba-integracion";
const DIA = 86_400_000;

async function pide(metodo, ruta, { cuerpo, cabeceras = {}, origen = ORIGEN, crudo } = {}) {
  const headers = { ...cabeceras };
  if (origen) headers.origin = origen;
  let body;
  if (crudo !== undefined) body = crudo;
  else if (cuerpo !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(cuerpo);
  }
  const respuesta = await exports.default.fetch(BASE + ruta, { method: metodo, headers, body });
  const texto = await respuesta.text();
  let datos = null;
  try {
    datos = JSON.parse(texto);
  } catch {
    datos = null;
  }
  return { estado: respuesta.status, datos, cabeceras: respuesta.headers };
}

const org = (token) => ({ "x-regalo-organizador": token });
const inv = (token) => ({ "x-regalo-invitacion": token });
const acc = (token) => ({ "x-regalo-acceso": token });
const claves = (p) => ({
  acceso: p.acceso,
  clave_publica: p.clave_publica,
  clave_privada_cifrada: p.clave_privada_cifrada,
  clave_iv: p.clave_iv,
});
const dentroDe = (dias) => new Date(Date.now() + dias * DIA).toISOString().slice(0, 10);

async function creaEvento(datos = {}) {
  const r = await pide("POST", "/api/eventos", {
    cabeceras: { "x-regalo-creador": CLAVE },
    cuerpo: { nombre: "Navidad en casa", ...datos },
  });
  expect(r.estado, JSON.stringify(r.datos)).toBe(201);
  return r.datos;
}

async function apunta(invitacion, nombre, ideas = []) {
  const p = await preparaParticipante();
  const r = await pide("POST", "/api/invitacion", { cabeceras: inv(invitacion), cuerpo: { nombre, ideas, ...claves(p) } });
  return { ...r, persona: { ...p, nombre, id: r.datos?.id } };
}

async function anadeAMano(organizador, nombre, ideas = []) {
  const p = await preparaParticipante();
  const r = await pide("POST", "/api/organizar/participantes", { cabeceras: org(organizador), cuerpo: { nombre, ideas, ...claves(p) } });
  return { ...r, persona: { ...p, nombre, id: r.datos?.id } };
}

async function apuntaVarios(invitacion, nombres) {
  const personas = [];
  for (const nombre of nombres) {
    const r = await apunta(invitacion, nombre, [`Algo para ${nombre}`]);
    expect(r.estado, JSON.stringify(r.datos)).toBe(201);
    personas.push(r.persona);
  }
  return personas;
}

/** Lo que hace el navegador de cada participante: pide /api/yo, descifra su clave privada y abre su sobre. */
async function revela(persona) {
  const r = await pide("GET", "/api/yo", { cabeceras: acc(persona.acceso) });
  expect(r.estado).toBe(200);
  const { evento, yo, participantes } = r.datos;
  const privada = await abrePrivada(persona.secreto, yo.clave_privada_cifrada, yo.clave_iv);
  const asignacion = await abreAsignacion(privada, evento.id, yo.id, yo.sobre);
  const receptor = participantes.find((p) => p.id === asignacion.receptor);
  return { asignacion, receptor, evento, yo, participantes };
}

const filas = async (sql, ...parametros) => (await env.DB.prepare(sql).bind(...parametros).all()).results;

describe("salud y rutas", () => {
  it("GET /api/salud responde con la versión y cabeceras de seguridad", async () => {
    const r = await pide("GET", "/api/salud");
    expect(r.estado).toBe(200);
    expect(r.datos).toEqual({ ok: true, version: expect.any(String), bd: true, creacion: true });
    expect(r.cabeceras.get("cache-control")).toBe("no-store");
    expect(r.cabeceras.get("x-content-type-options")).toBe("nosniff");
    expect(r.cabeceras.get("referrer-policy")).toBe("no-referrer");
    expect(r.cabeceras.get("content-type")).toMatch(/application\/json/);
  });

  it("404 y 405 en castellano", async () => {
    const r404 = await pide("GET", "/api/nada");
    expect(r404.estado).toBe(404);
    expect(r404.datos.error).toBe("No existe.");
    const r405 = await pide("DELETE", "/api/salud");
    expect(r405.estado).toBe(405);
    expect(r405.cabeceras.get("allow")).toContain("GET");
  });
});

describe("flujo completo", () => {
  it("crear → 3 inscripciones + 1 a mano → exclusiones → sorteo → cada cual abre su sobre", async () => {
    const { id, organizador, invitacion } = await creaEvento({
      fecha: dentroDe(20),
      presupuesto: "unos 30 €",
      mensaje: "¡Nos vemos en Nochebuena!",
    });
    expect(organizador).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(invitacion).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const publica = await pide("GET", "/api/invitacion", { cabeceras: inv(invitacion) });
    expect(publica.estado).toBe(200);
    expect(publica.datos.evento).toMatchObject({ id, nombre: "Navidad en casa", presupuesto: "unos 30 €", inscripcion_abierta: true });
    expect(publica.datos.participantes).toEqual([]);

    const [ana, luis, marta] = await apuntaVarios(invitacion, ["Ana", "Luis", "Marta"]);
    const abuela = await anadeAMano(organizador, "Abuela Carmen", ["Una novela", "https://example.com/bufanda"]);
    expect(abuela.estado).toBe(201);
    const personas = [ana, luis, marta, abuela.persona];

    const tras = await pide("GET", "/api/invitacion", { cabeceras: inv(invitacion) });
    expect(tras.datos.participantes).toEqual(["Ana", "Luis", "Marta", "Abuela Carmen"]);

    const excl = await pide("PUT", "/api/organizar/exclusiones", { cabeceras: org(organizador), cuerpo: [[ana.id, luis.id]] });
    expect(excl.estado).toBe(200);
    expect(excl.datos.posible).toBe(true);

    const antes = await pide("GET", "/api/organizar", { cabeceras: org(organizador) });
    expect(antes.estado).toBe(200);
    expect(antes.datos.invitacion).toBe(invitacion);
    expect(antes.datos.evento.estado).toBe("abierto");
    expect(antes.datos.participantes.map((p) => [p.nombre, p.nIdeas, p.registrado, p.visto])).toEqual([
      ["Ana", 1, true, false],
      ["Luis", 1, true, false],
      ["Marta", 1, true, false],
      ["Abuela Carmen", 2, false, false],
    ]);
    expect(antes.datos.exclusiones).toEqual([[ana.id, luis.id].sort()]);

    const sorteo = await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) });
    expect(sorteo.estado, JSON.stringify(sorteo.datos)).toBe(200);
    expect(sorteo.datos).toMatchObject({ ok: true, sorteo: 1, participantes: 4 });

    const asignacion = new Map();
    for (const persona of personas) {
      const { asignacion: a, receptor, participantes } = await revela(persona);
      expect(a.sorteo).toBe(1);
      expect(receptor).toBeTruthy();
      expect(receptor.ideas.length).toBeGreaterThan(0);
      expect(participantes).toHaveLength(4);
      asignacion.set(persona.id, a.receptor);
    }
    const ids = personas.map((p) => p.id);
    expect(esAsignacionValida(ids, asignacion, [[ana.id, luis.id]])).toBe(true);
    expect(asignacion.get(ana.id)).not.toBe(luis.id);
    expect(asignacion.get(luis.id)).not.toBe(ana.id);

    // En D1 no hay ni tokens ni parejas en claro.
    const eventos = await filas("SELECT * FROM eventos WHERE id = ?1", id);
    const participantes = await filas("SELECT * FROM participantes WHERE evento_id = ?1", id);
    const volcado = JSON.stringify({ eventos, participantes });
    for (const secreto of [organizador, invitacion, ...personas.flatMap((p) => [p.secreto, p.acceso])]) {
      expect(volcado).not.toContain(secreto);
    }
    expect(volcado).not.toContain("receptor");
    for (const fila of participantes) {
      const sobre = JSON.parse(fila.sobre);
      expect(Object.keys(sobre).sort()).toEqual(["ct", "epk", "iv", "v"]);
      const { id: propio, ...resto } = fila;
      for (const otro of ids.filter((x) => x !== propio)) expect(JSON.stringify(resto)).not.toContain(otro);
    }
    for (const fila of eventos) for (const otro of ids) expect(JSON.stringify(fila)).not.toContain(otro);

    // Quien organiza no puede abrir los sobres de quien se apuntó: su clave privada solo se descifra con su enlace.
    const yoAna = await pide("GET", "/api/yo", { cabeceras: acc(ana.acceso) });
    await expect(abrePrivada(nuevoToken(), yoAna.datos.yo.clave_privada_cifrada, yoAna.datos.yo.clave_iv)).rejects.toThrow();

    // «Ya lo ha visto»
    expect((await pide("POST", "/api/yo/visto", { cabeceras: acc(ana.acceso) })).estado).toBe(200);
    expect((await pide("POST", "/api/yo/visto", { cabeceras: acc(marta.acceso) })).estado).toBe(200);
    const despues = await pide("GET", "/api/organizar", { cabeceras: org(organizador) });
    expect(despues.datos.evento).toMatchObject({ estado: "sorteado", sorteo: 1 });
    expect(despues.datos.participantes.map((p) => p.visto)).toEqual([true, false, true, false]);
    expect((await pide("GET", "/api/yo", { cabeceras: acc(ana.acceso) })).datos.yo.visto).toBe(true);

    // Ideas propias: las ve todo el mundo en /api/yo.
    const ideas = await pide("PUT", "/api/yo/ideas", { cabeceras: acc(luis.acceso), cuerpo: { ideas: ["  Calcetines ", "", "Un puzle"] } });
    expect(ideas.estado).toBe(200);
    expect(ideas.datos.ideas).toEqual(["Calcetines", "Un puzle"]);
    const vistaMarta = await pide("GET", "/api/yo", { cabeceras: acc(marta.acceso) });
    expect(vistaMarta.datos.participantes.find((p) => p.id === luis.id).ideas).toEqual(["Calcetines", "Un puzle"]);
    // Cambiar ideas no anula el sorteo.
    expect(vistaMarta.datos.evento.estado).toBe("sorteado");
  });

  it("editar ideas en dos sorteos hechos conserva sus enlaces, sobres, exclusiones y estado", async () => {
    const eventos = [await creaEvento(), await creaEvento()];
    const grupos = [];
    for (const evento of eventos) {
      const personas = await apuntaVarios(evento.invitacion, ["Ana", "Luis", "Marta", "Pedro"]);
      grupos.push(personas);
      expect((await pide("PUT", "/api/organizar/exclusiones", {
        cabeceras: org(evento.organizador), cuerpo: [[personas[0].id, personas[1].id]],
      })).estado).toBe(200);
      expect((await pide("POST", "/api/organizar/sorteo", { cabeceras: org(evento.organizador) })).estado).toBe(200);
      await pide("POST", "/api/yo/visto", { cabeceras: acc(personas[0].acceso) });
    }
    const ids = eventos.map((e) => e.id);
    const consultaEventos = "SELECT * FROM eventos WHERE id IN (?1, ?2) ORDER BY id";
    const consultaPersonas = "SELECT * FROM participantes WHERE evento_id IN (?1, ?2) ORDER BY id";
    const consultaExclusiones = "SELECT * FROM exclusiones WHERE evento_id IN (?1, ?2) ORDER BY evento_id, a, b";
    const antes = {
      eventos: await filas(consultaEventos, ...ids),
      personas: await filas(consultaPersonas, ...ids),
      exclusiones: await filas(consultaExclusiones, ...ids),
    };
    const cambios = new Map([[grupos[0][0].id, ["Un regalo de última hora", "https://example.com/regalo"]], [grupos[1][1].id, []]]);
    for (const persona of grupos.flat().filter((p) => cambios.has(p.id))) {
      const ideas = cambios.get(persona.id);
      expect((await pide("PUT", "/api/yo/ideas", { cabeceras: acc(persona.acceso), cuerpo: { ideas } })).estado).toBe(200);
    }
    expect(await filas(consultaEventos, ...ids)).toEqual(antes.eventos);
    expect(await filas(consultaExclusiones, ...ids)).toEqual(antes.exclusiones);
    expect(await filas(consultaPersonas, ...ids)).toEqual(
      antes.personas.map((p) => cambios.has(p.id) ? { ...p, ideas: JSON.stringify(cambios.get(p.id)) } : p),
    );
    for (const personas of grupos) {
      const vista = await revela(personas[2]);
      expect(vista.evento.estado).toBe("sorteado");
      expect(vista.participantes.map((p) => p.id).sort()).toEqual(personas.map((p) => p.id).sort());
      for (const persona of vista.participantes.filter((p) => cambios.has(p.id))) {
        expect(persona.ideas).toEqual(cambios.get(persona.id));
      }
    }
  });
});

describe("rehacer el sorteo y cambios de personas", () => {
  it("añadir, quitar o cambiar un enlace anula el sorteo; rehacerlo da un número nuevo", async () => {
    const { organizador, invitacion } = await creaEvento();
    const personas = await apuntaVarios(invitacion, ["Ana", "Luis", "Marta"]);
    expect((await pide("POST", "/api/yo/visto", { cabeceras: acc(personas[0].acceso) })).estado).toBe(409);

    expect((await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) })).datos.sorteo).toBe(1);
    await pide("POST", "/api/yo/visto", { cabeceras: acc(personas[0].acceso) });

    // Rehacer: sobres nuevos, número 2 y «visto» a cero.
    expect((await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) })).datos.sorteo).toBe(2);
    for (const persona of personas) expect((await revela(persona)).asignacion.sorteo).toBe(2);
    expect((await pide("GET", "/api/yo", { cabeceras: acc(personas[0].acceso) })).datos.yo.visto).toBe(false);

    // Tras el sorteo ya no se puede apuntar nadie por la invitación…
    const tarde = await apunta(invitacion, "Pedro");
    expect(tarde.estado).toBe(409);
    expect(tarde.datos.error).toMatch(/ya está hecho/);

    // …pero quien organiza sí puede añadir, y eso anula el sorteo.
    const pedro = await anadeAMano(organizador, "Pedro");
    expect(pedro.estado).toBe(201);
    expect(pedro.datos.sorteo_anulado).toBe(true);
    let estado = await pide("GET", "/api/organizar", { cabeceras: org(organizador) });
    expect(estado.datos.evento.estado).toBe("abierto");
    expect((await filas("SELECT COUNT(*) AS n FROM participantes WHERE evento_id = ?1 AND sobre IS NOT NULL", estado.datos.evento.id))[0].n).toBe(0);
    expect((await pide("GET", "/api/yo", { cabeceras: acc(personas[1].acceso) })).datos.yo.sobre).toBeNull();
    expect((await pide("POST", "/api/yo/visto", { cabeceras: acc(personas[1].acceso) })).estado).toBe(409);

    const todos = [...personas, pedro.persona];
    expect((await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) })).datos.sorteo).toBe(3);
    const asignacion = new Map();
    for (const persona of todos) asignacion.set(persona.id, (await revela(persona)).asignacion.receptor);
    expect(esAsignacionValida(todos.map((p) => p.id), asignacion)).toBe(true);

    // Quitar a alguien también lo anula.
    const quitar = await pide("DELETE", `/api/organizar/participantes/${pedro.persona.id}`, { cabeceras: org(organizador) });
    expect(quitar.estado).toBe(200);
    expect(quitar.datos.sorteo_anulado).toBe(true);
    expect((await pide("GET", "/api/yo", { cabeceras: acc(pedro.persona.acceso) })).estado).toBe(401);
    expect((await pide("DELETE", `/api/organizar/participantes/${pedro.persona.id}`, { cabeceras: org(organizador) })).estado).toBe(404);

    // Enlace nuevo tras el sorteo: el anterior deja de valer y hay que rehacer.
    expect((await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) })).datos.sorteo).toBe(4);
    const nuevo = await preparaParticipante();
    const enlace = await pide("POST", `/api/organizar/participantes/${personas[2].id}/enlace`, {
      cabeceras: org(organizador),
      cuerpo: claves(nuevo),
    });
    expect(enlace.estado).toBe(200);
    expect(enlace.datos.sorteo_anulado).toBe(true);
    expect((await pide("GET", "/api/yo", { cabeceras: acc(personas[2].acceso) })).estado).toBe(401);
    const conNuevo = await pide("GET", "/api/yo", { cabeceras: acc(nuevo.acceso) });
    expect(conNuevo.estado).toBe(200);
    expect(conNuevo.datos.yo).toMatchObject({ nombre: "Marta", origen: "organizador", sobre: null });
    estado = await pide("GET", "/api/organizar", { cabeceras: org(organizador) });
    expect(estado.datos.evento.estado).toBe("abierto");
    expect(estado.datos.participantes.find((p) => p.nombre === "Marta").registrado).toBe(false);

    expect((await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) })).datos.sorteo).toBe(5);
    const marta = { ...personas[2], ...nuevo };
    expect((await revela(marta)).asignacion.sorteo).toBe(5);
  });

  it("cambiar las exclusiones después del sorteo también lo anula", async () => {
    const { organizador, invitacion } = await creaEvento();
    const [a, b] = await apuntaVarios(invitacion, ["Ana", "Luis", "Marta", "Pedro"]);
    await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) });
    const mismas = await pide("PUT", "/api/organizar/exclusiones", { cabeceras: org(organizador), cuerpo: { exclusiones: [] } });
    expect(mismas.datos.sorteo_anulado).toBe(false);
    const r = await pide("PUT", "/api/organizar/exclusiones", { cabeceras: org(organizador), cuerpo: { exclusiones: [[b.id, a.id]] } });
    expect(r.datos.sorteo_anulado).toBe(true);
    expect((await pide("GET", "/api/organizar", { cabeceras: org(organizador) })).datos.evento.estado).toBe("abierto");
  });
});

describe("exclusiones", () => {
  it("valida las parejas y avisa si el sorteo es imposible", async () => {
    const { organizador, invitacion } = await creaEvento();
    const [ana, luis, marta] = await apuntaVarios(invitacion, ["Ana", "Luis", "Marta"]);
    const cab = org(organizador);
    expect((await pide("PUT", "/api/organizar/exclusiones", { cabeceras: cab, cuerpo: [[ana.id, ana.id]] })).estado).toBe(400);
    expect((await pide("PUT", "/api/organizar/exclusiones", { cabeceras: cab, cuerpo: [[ana.id, "desconocido"]] })).estado).toBe(400);
    expect((await pide("PUT", "/api/organizar/exclusiones", { cabeceras: cab, cuerpo: [ana.id] })).estado).toBe(400);
    expect((await pide("PUT", "/api/organizar/exclusiones", { cabeceras: cab, cuerpo: { nada: 1 } })).estado).toBe(400);

    const r = await pide("PUT", "/api/organizar/exclusiones", { cabeceras: cab, cuerpo: [[ana.id, luis.id], [luis.id, ana.id]] });
    expect(r.estado).toBe(200);
    expect(r.datos.exclusiones).toHaveLength(1);
    expect(r.datos.posible).toBe(false);

    const sorteo = await pide("POST", "/api/organizar/sorteo", { cabeceras: cab });
    expect(sorteo.estado).toBe(409);
    expect(sorteo.datos.error).toMatch(/exclusiones/);
    expect(sorteo.datos.codigo).toBe("imposible");

    // Quitar a una persona borra sus exclusiones.
    await pide("DELETE", `/api/organizar/participantes/${luis.id}`, { cabeceras: cab });
    expect((await pide("GET", "/api/organizar", { cabeceras: cab })).datos.exclusiones).toEqual([]);
    expect(marta.id).toBeTruthy();
  });

  it("con menos de 3 personas no hay sorteo", async () => {
    const { organizador, invitacion } = await creaEvento();
    await apuntaVarios(invitacion, ["Ana", "Luis"]);
    const r = await pide("POST", "/api/organizar/sorteo", { cabeceras: org(organizador) });
    expect(r.estado).toBe(409);
    expect(r.datos.error).toMatch(/al menos 3/);
    expect(r.datos).toMatchObject({ codigo: "pocos", min: 3 });
  });
});

describe("CORS", () => {
  it("preflight de un origen permitido", async () => {
    const r = await pide("OPTIONS", "/api/organizar", {
      cabeceras: { "access-control-request-method": "GET", "access-control-request-headers": "x-regalo-organizador" },
    });
    expect(r.estado).toBe(204);
    expect(r.cabeceras.get("access-control-allow-origin")).toBe(ORIGEN);
    expect(r.cabeceras.get("access-control-allow-headers")).toContain("x-regalo-organizador");
    expect(r.cabeceras.get("access-control-allow-headers")).toContain("x-regalo-acceso");
    expect(r.cabeceras.get("access-control-allow-methods")).toContain("PATCH");
    expect(r.cabeceras.get("access-control-allow-credentials")).toBeNull();
    expect(r.cabeceras.get("vary")).toMatch(/Origin/);
    expect(r.cabeceras.get("cache-control")).toBe("no-store");
  });

  it("el otro origen permitido (espora-net.github.io) también vale", async () => {
    const r = await pide("GET", "/api/salud", { origen: "https://espora-net.github.io" });
    expect(r.estado).toBe(200);
    expect(r.cabeceras.get("access-control-allow-origin")).toBe("https://espora-net.github.io");
  });

  it("rechaza orígenes que no están en la lista", async () => {
    const pre = await pide("OPTIONS", "/api/organizar", { origen: "https://malo.example" });
    expect(pre.estado).toBe(403);
    expect(pre.cabeceras.get("access-control-allow-origin")).toBeNull();
    const get = await pide("GET", "/api/salud", { origen: "https://malo.example" });
    expect(get.estado).toBe(403);
    expect(get.datos.error).toBe("Origen no permitido.");
    expect(get.cabeceras.get("access-control-allow-origin")).toBeNull();
    expect((await pide("GET", "/api/salud", { origen: "null" })).estado).toBe(403);
  });

  it("sin Origin (curl) responde sin cabeceras CORS", async () => {
    const r = await pide("GET", "/api/salud", { origen: null });
    expect(r.estado).toBe(200);
    expect(r.cabeceras.get("access-control-allow-origin")).toBeNull();
  });
});

describe("autenticación", () => {
  it("clave de creación", async () => {
    const cuerpo = { nombre: "Prueba" };
    expect((await pide("POST", "/api/eventos", { cuerpo })).estado).toBe(401);
    const mala = await pide("POST", "/api/eventos", { cabeceras: { "x-regalo-creador": "otra" }, cuerpo });
    expect(mala.estado).toBe(401);
    expect(mala.datos.error).toMatch(/clave de creación/);
    const sinConfigurar = await atiende(
      new Request(`${BASE}/api/eventos`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-regalo-creador": "" },
        body: JSON.stringify(cuerpo),
      }),
      { ...env, CLAVE_CREADOR: undefined },
    );
    expect(sinConfigurar.status).toBe(503);
  });

  it("tokens ausentes, mal formados, desconocidos o del tipo equivocado dan 401 genérico", async () => {
    const { organizador, invitacion } = await creaEvento();
    const [ana] = await apuntaVarios(invitacion, ["Ana"]);
    const casos = [
      ["GET", "/api/organizar", {}],
      ["GET", "/api/organizar", org("corto")],
      ["GET", "/api/organizar", org(nuevoToken())],
      ["GET", "/api/organizar", org(invitacion)],
      ["GET", "/api/organizar", org(ana.acceso)],
      ["GET", "/api/organizar", { "x-regalo-invitacion": organizador }],
      ["POST", "/api/organizar/sorteo", org(nuevoToken())],
      ["DELETE", "/api/organizar", org(nuevoToken())],
      ["GET", "/api/invitacion", inv(organizador)],
      ["GET", "/api/invitacion", inv(nuevoToken())],
      ["GET", "/api/yo", acc(ana.secreto)],
      ["GET", "/api/yo", acc(nuevoToken())],
      ["GET", "/api/yo", acc(organizador)],
      ["POST", "/api/yo/visto", {}],
    ];
    for (const [metodo, ruta, cabeceras] of casos) {
      const r = await pide(metodo, ruta, { cabeceras });
      expect(r.estado, `${metodo} ${ruta}`).toBe(401);
      expect(r.datos.error).toBe("Este enlace no es válido o ha caducado.");
      expect(r.datos.codigo).toBe("enlace");
    }
  });
});

describe("límites y validación", () => {
  it("textos demasiado largos o vacíos", async () => {
    const cab = { "x-regalo-creador": CLAVE };
    const malos = [
      { nombre: "" },
      { nombre: "x".repeat(81) },
      { nombre: "Ok", mensaje: "x".repeat(501) },
      { nombre: "Ok", presupuesto: "x".repeat(41) },
      { nombre: "Ok", fecha: "2026-02-30" },
      { nombre: 7 },
    ];
    for (const cuerpo of malos) expect((await pide("POST", "/api/eventos", { cabeceras: cab, cuerpo })).estado).toBe(400);
    const largo80 = await pide("POST", "/api/eventos", { cabeceras: cab, cuerpo: { nombre: "x".repeat(81) } });
    expect(largo80.datos).toMatchObject({ codigo: "largo", campo: "evento", max: 80 });

    const { invitacion } = await creaEvento();
    expect((await apunta(invitacion, "x".repeat(41))).estado).toBe(400);
    expect((await apunta(invitacion, "   ")).estado).toBe(400);
    expect((await apunta(invitacion, "Ana", Array(13).fill("idea"))).estado).toBe(400);
    expect((await apunta(invitacion, "Ana", ["x".repeat(301)])).estado).toBe(400);
    const largo = await apunta(invitacion, "Ana", Array(12).fill("x".repeat(300)));
    expect(largo.estado).toBe(201);
    const ana = largo.persona;
    expect((await pide("PUT", "/api/yo/ideas", { cabeceras: acc(ana.acceso), cuerpo: { ideas: Array(13).fill("x") } })).estado).toBe(400);

    // Claves mal formadas
    const p = await preparaParticipante();
    const sinClave = await pide("POST", "/api/invitacion", { cabeceras: inv(invitacion), cuerpo: { nombre: "Eva", ...claves(p), clave_publica: "AAAA" } });
    expect(sinClave.estado).toBe(400);
    const sinIv = await pide("POST", "/api/invitacion", { cabeceras: inv(invitacion), cuerpo: { nombre: "Eva", ...claves(p), clave_iv: "AAAA" } });
    expect(sinIv.estado).toBe(400);
    const sinAcceso = await pide("POST", "/api/invitacion", { cabeceras: inv(invitacion), cuerpo: { nombre: "Eva", ...claves(p), acceso: "x" } });
    expect(sinAcceso.estado).toBe(400);
  });

  it("cuerpo de más de 32 KB, sin JSON o con JSON roto", async () => {
    const { invitacion } = await creaEvento();
    const enorme = await pide("POST", "/api/invitacion", {
      cabeceras: { ...inv(invitacion), "content-type": "application/json" },
      crudo: JSON.stringify({ nombre: "Ana", relleno: "x".repeat(33 * 1024) }),
    });
    expect(enorme.estado).toBe(413);
    const texto = await pide("POST", "/api/invitacion", { cabeceras: { ...inv(invitacion), "content-type": "text/plain" }, crudo: "{}" });
    expect(texto.estado).toBe(415);
    const roto = await pide("POST", "/api/invitacion", { cabeceras: { ...inv(invitacion), "content-type": "application/json" }, crudo: "{nombre" });
    expect(roto.estado).toBe(400);
  });

  it("como mucho 40 personas", async () => {
    const { organizador, invitacion } = await creaEvento();
    const p = await preparaParticipante();
    for (let i = 0; i < 40; i++) {
      const r = await pide("POST", "/api/invitacion", {
        cabeceras: inv(invitacion),
        cuerpo: { nombre: `Persona ${i}`, ...claves(p), acceso: nuevoToken() },
      });
      expect(r.estado).toBe(201);
    }
    const extra = await pide("POST", "/api/invitacion", { cabeceras: inv(invitacion), cuerpo: { nombre: "Una más", ...claves(p), acceso: nuevoToken() } });
    expect(extra.estado).toBe(409);
    expect(extra.datos.error).toMatch(/40/);
    expect((await anadeAMano(organizador, "Otra más")).estado).toBe(409);
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(invitacion) })).datos.plazas).toBe(0);
  });

  it("nombres repetidos sin distinguir mayúsculas ni tildes", async () => {
    const { organizador, invitacion } = await creaEvento();
    expect((await apunta(invitacion, "José Luis")).estado).toBe(201);
    for (const nombre of ["jose luis", "  JOSÉ   LUIS ", "Jose\u0301 Luis"]) {
      const r = await apunta(invitacion, nombre);
      expect(r.estado, nombre).toBe(409);
      expect(r.datos.error).toMatch(/Ya hay alguien que se llama/);
      expect(r.datos).toMatchObject({ codigo: "repetido", nombre: nombre.trim().replace(/\s+/g, " ").normalize("NFC") });
    }
    expect((await anadeAMano(organizador, "JOSE LUIS")).estado).toBe(409);
    expect((await apunta(invitacion, "José Luis M.")).estado).toBe(201);
  });
});

describe("inscripción e invitación", () => {
  it("cerrar y abrir la inscripción", async () => {
    const { organizador, invitacion } = await creaEvento();
    const cerrar = await pide("PATCH", "/api/organizar", { cabeceras: org(organizador), cuerpo: { inscripcion_abierta: false } });
    expect(cerrar.estado).toBe(200);
    expect(cerrar.datos.evento.inscripcion_abierta).toBe(false);
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(invitacion) })).datos.evento.inscripcion_abierta).toBe(false);
    const r = await apunta(invitacion, "Ana");
    expect(r.estado).toBe(409);
    expect(r.datos.error).toMatch(/inscripción está cerrada/);
    expect((await pide("PATCH", "/api/organizar", { cabeceras: org(organizador), cuerpo: { inscripcion_abierta: "no" } })).estado).toBe(400);
    await pide("PATCH", "/api/organizar", { cabeceras: org(organizador), cuerpo: { inscripcion_abierta: true } });
    expect((await apunta(invitacion, "Ana")).estado).toBe(201);
  });

  it("cambiar el enlace de invitación invalida el anterior", async () => {
    const { organizador, invitacion } = await creaEvento();
    const r = await pide("POST", "/api/organizar/invitacion", { cabeceras: org(organizador) });
    expect(r.estado).toBe(200);
    expect(r.datos.invitacion).not.toBe(invitacion);
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(invitacion) })).estado).toBe(401);
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(r.datos.invitacion) })).estado).toBe(200);
    expect((await pide("GET", "/api/organizar", { cabeceras: org(organizador) })).datos.invitacion).toBe(r.datos.invitacion);
  });

  it("editar el sorteo recalcula la caducidad", async () => {
    const { id, organizador } = await creaEvento();
    const sinFecha = (await filas("SELECT creado, caduca FROM eventos WHERE id = ?1", id))[0];
    expect(Date.parse(sinFecha.caduca) - Date.parse(sinFecha.creado)).toBe(180 * DIA);
    const fecha = dentroDe(30);
    const r = await pide("PATCH", "/api/organizar", {
      cabeceras: org(organizador),
      cuerpo: { nombre: "Reyes", fecha, presupuesto: "20 €", mensaje: "Hola\nfamilia" },
    });
    expect(r.estado).toBe(200);
    expect(r.datos.evento).toMatchObject({ nombre: "Reyes", fecha, presupuesto: "20 €", mensaje: "Hola\nfamilia" });
    expect(r.datos.evento.caduca).toBe(new Date(Date.parse(`${fecha}T00:00:00Z`) + 60 * DIA).toISOString());
    expect((await pide("PATCH", "/api/organizar", { cabeceras: org(organizador), cuerpo: { fecha: "ayer" } })).estado).toBe(400);
    expect((await pide("PATCH", "/api/organizar", { cabeceras: org(organizador), cuerpo: { nombre: "" } })).estado).toBe(400);
  });

  it("guarda para quién es el sorteo (familia por defecto) y se puede cambiar", async () => {
    const familia = await creaEvento();
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(familia.invitacion) })).datos.evento.grupo).toBe("familia");
    const trabajo = await creaEvento({ nombre: "Comida de empresa", grupo: "trabajo" });
    expect((await pide("GET", "/api/organizar", { cabeceras: org(trabajo.organizador) })).datos.evento.grupo).toBe("trabajo");
    expect((await filas("SELECT grupo FROM eventos WHERE id = ?1", trabajo.id))[0].grupo).toBe("trabajo");
    const r = await pide("PATCH", "/api/organizar", { cabeceras: org(trabajo.organizador), cuerpo: { grupo: "amigos" } });
    expect(r.datos.evento.grupo).toBe("amigos");
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(trabajo.invitacion) })).datos.evento.grupo).toBe("amigos");
    const malo = await pide("POST", "/api/eventos", { cabeceras: { "x-regalo-creador": CLAVE }, cuerpo: { nombre: "X", grupo: "vecinos" } });
    expect(malo.estado).toBe(400);
    expect(malo.datos.codigo).toBe("grupo");
    expect((await pide("PATCH", "/api/organizar", { cabeceras: org(trabajo.organizador), cuerpo: { grupo: 3 } })).estado).toBe(400);
  });
});

describe("borrado y caducidad", () => {
  it("borrar el sorteo borra todos sus datos", async () => {
    const { id, organizador, invitacion } = await creaEvento();
    const [ana, luis] = await apuntaVarios(invitacion, ["Ana", "Luis", "Marta"]);
    await pide("PUT", "/api/organizar/exclusiones", { cabeceras: org(organizador), cuerpo: [[ana.id, luis.id]] });
    const r = await pide("DELETE", "/api/organizar", { cabeceras: org(organizador) });
    expect(r.estado).toBe(200);
    expect(await filas("SELECT id FROM eventos WHERE id = ?1", id)).toEqual([]);
    expect(await filas("SELECT id FROM participantes WHERE evento_id = ?1", id)).toEqual([]);
    expect(await filas("SELECT a FROM exclusiones WHERE evento_id = ?1", id)).toEqual([]);
    expect((await pide("GET", "/api/organizar", { cabeceras: org(organizador) })).estado).toBe(401);
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(invitacion) })).estado).toBe(401);
    expect((await pide("GET", "/api/yo", { cabeceras: acc(ana.acceso) })).estado).toBe(401);
  });

  it("el cron diario borra los sorteos caducados y nada más", async () => {
    const pronto = await creaEvento({ fecha: dentroDe(10) });
    const sinFecha = await creaEvento();
    const [ana] = await apuntaVarios(pronto.invitacion, ["Ana", "Luis"]);
    await apuntaVarios(sinFecha.invitacion, ["Eva"]);
    const momento = new Date(Date.now() + 100 * DIA);
    await worker.scheduled(createScheduledController({ scheduledTime: momento, cron: "17 3 * * *" }), env);
    expect(await filas("SELECT id FROM eventos WHERE id = ?1", pronto.id)).toEqual([]);
    expect(await filas("SELECT id FROM participantes WHERE evento_id = ?1", pronto.id)).toEqual([]);
    expect(await filas("SELECT id FROM eventos WHERE id = ?1", sinFecha.id)).toHaveLength(1);
    expect(await filas("SELECT id FROM participantes WHERE evento_id = ?1", sinFecha.id)).toHaveLength(1);
    expect((await pide("GET", "/api/yo", { cabeceras: acc(ana.acceso) })).estado).toBe(401);
  });

  it("un sorteo caducado deja de responder aunque el cron no haya pasado todavía", async () => {
    const { id, organizador, invitacion } = await creaEvento();
    await env.DB.prepare("UPDATE eventos SET caduca = ?2 WHERE id = ?1").bind(id, new Date(Date.now() - 1000).toISOString()).run();
    expect((await pide("GET", "/api/organizar", { cabeceras: org(organizador) })).estado).toBe(401);
    expect((await pide("GET", "/api/invitacion", { cabeceras: inv(invitacion) })).estado).toBe(401);
  });
});
