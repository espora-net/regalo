// Rutas de la API de Regalo. Todo en JSON y con mensajes en castellano. Ningún token, secreto ni asignación del sorteo
// se escribe nunca en los registros.

import {
  RE_B64URL,
  RE_TOKEN,
  cifraAsignacion,
  cifraConToken,
  deBase64url,
  descifraConToken,
  igualesSeguro,
  importaPublica,
  nuevoId,
  nuevoToken,
  sha256Hex,
} from "../../web/js/cripto.js";
import { ErrorSorteo, MINIMO_PARTICIPANTES, esPosible, sortea } from "../../web/js/sorteo.js";
import * as N from "../../web/js/normaliza.js";
import { ErrorHttp, json, leeJson, noAutorizado } from "./http.js";

export const VERSION = "1.0.0";

const DIA = 86_400_000;
const INFO_INVITACION = "regalo-invitacion-v1";
const ahora = () => new Date().toISOString();

/** Hasta cuándo se guardan los datos: fecha del sorteo + 60 días, o creación + 180 días si no hay fecha. */
export function calculaCaduca(fecha, creado) {
  if (fecha) {
    const [a, m, d] = fecha.split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, d) + 60 * DIA).toISOString();
  }
  return new Date(new Date(creado).getTime() + 180 * DIA).toISOString();
}

function eventoPublico(e) {
  return {
    id: e.id,
    nombre: e.nombre,
    fecha: e.fecha,
    presupuesto: e.presupuesto,
    mensaje: e.mensaje,
    grupo: e.grupo ?? "familia",
    estado: e.estado,
    sorteo: e.sorteo,
    sorteado_en: e.sorteado_en,
    inscripcion_abierta: Boolean(e.inscripcion_abierta),
    caduca: e.caduca,
  };
}

const leeIdeas = (texto) => {
  try {
    const lista = JSON.parse(texto);
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
};

// ---------- Identificación ----------

async function hashDeCabecera(request, cabecera) {
  const token = request.headers.get(cabecera);
  if (!token || !RE_TOKEN.test(token)) throw noAutorizado();
  return { token, hash: await sha256Hex(token) };
}

async function comoOrganizador(request, env) {
  const { token, hash } = await hashDeCabecera(request, "x-regalo-organizador");
  const evento = await env.DB.prepare("SELECT * FROM eventos WHERE organizador_hash = ?1 AND caduca > ?2").bind(hash, ahora()).first();
  if (!evento) throw noAutorizado();
  return { evento, token };
}

async function comoInvitado(request, env) {
  const { hash } = await hashDeCabecera(request, "x-regalo-invitacion");
  const evento = await env.DB.prepare("SELECT * FROM eventos WHERE invitacion_hash = ?1 AND caduca > ?2").bind(hash, ahora()).first();
  if (!evento) throw noAutorizado();
  return { evento };
}

async function comoParticipante(request, env) {
  const { hash } = await hashDeCabecera(request, "x-regalo-acceso");
  const [personas, eventos] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM participantes WHERE acceso_hash = ?1").bind(hash),
    env.DB.prepare(
      "SELECT e.* FROM eventos e JOIN participantes p ON p.evento_id = e.id WHERE p.acceso_hash = ?1 AND e.caduca > ?2",
    ).bind(hash, ahora()),
  ]);
  const yo = personas.results[0];
  const evento = eventos.results[0];
  if (!yo || !evento) throw noAutorizado();
  return { yo, evento };
}

// ---------- Validación ----------

/** Material de un enlace personal generado en el navegador: token de acceso, clave pública y privada cifrada. */
async function clavesDe(cuerpo) {
  const { acceso, clave_publica, clave_privada_cifrada, clave_iv } = cuerpo;
  if (typeof acceso !== "string" || !RE_TOKEN.test(acceso)) throw new ErrorHttp(400, "Faltan los datos del enlace personal.", { codigo: "claves" });
  try {
    await importaPublica(clave_publica);
  } catch {
    throw new ErrorHttp(400, "La clave pública no es válida.", { codigo: "claves" });
  }
  if (
    typeof clave_privada_cifrada !== "string" ||
    !RE_B64URL.test(clave_privada_cifrada) ||
    clave_privada_cifrada.length < 40 ||
    clave_privada_cifrada.length > 600
  ) {
    throw new ErrorHttp(400, "La clave privada cifrada no es válida.", { codigo: "claves" });
  }
  let iv;
  try {
    iv = deBase64url(clave_iv);
  } catch {
    iv = null;
  }
  if (!iv || iv.length !== 12) throw new ErrorHttp(400, "La clave privada cifrada no es válida.", { codigo: "claves" });
  return { acceso_hash: await sha256Hex(acceso), clave_publica, clave_privada_cifrada, clave_iv };
}

const mensajeRepetido = (nombre) =>
  `Ya hay alguien que se llama «${nombre}» en este sorteo. Añade una inicial o un apellido para distinguiros.`;

function errorDeRestriccion(err, nombre) {
  const m = String(err?.message ?? err);
  if (m.includes("nombre_clave")) return new ErrorHttp(409, mensajeRepetido(nombre), { codigo: "repetido", nombre });
  if (m.includes("acceso_hash")) return new ErrorHttp(409, "Ese enlace personal ya está en uso.", { codigo: "conflicto" });
  if (m.includes("CHECK constraint")) return new ErrorHttp(409, "Ha cambiado algo a la vez que esto. Vuelve a intentarlo.", { codigo: "conflicto" });
  return null;
}

// Tras cualquier cambio de personas, claves o exclusiones el sorteo hecho deja de valer: se vacían los sobres, el evento
// vuelve a «abierto» y sube la versión (el sorteo solo se guarda si la versión no ha cambiado mientras se hacía).
function anulaSorteo(env, eventoId, momento, condicion = "", ...parametros) {
  return [
    env.DB.prepare(`UPDATE participantes SET sobre = NULL, visto = 0 WHERE evento_id = ?1 ${condicion}`).bind(eventoId, ...parametros),
    env.DB.prepare(
      `UPDATE eventos SET estado = 'abierto', version = version + 1, actualizado = ?${parametros.length + 2} WHERE id = ?1 ${condicion}`,
    ).bind(eventoId, ...parametros, momento),
  ];
}

async function insertaParticipante(env, evento, datos, { porInvitacion }) {
  const clave = N.claveNombre(datos.nombre);
  const { results } = await env.DB.prepare("SELECT nombre_clave FROM participantes WHERE evento_id = ?1").bind(evento.id).all();
  if (results.length >= N.LIMITES.participantes) throw errorLleno();
  if (results.some((fila) => fila.nombre_clave === clave)) {
    throw new ErrorHttp(409, mensajeRepetido(datos.nombre), { codigo: "repetido", nombre: datos.nombre });
  }

  const id = nuevoId(9);
  const momento = ahora();
  const soloAbierto = porInvitacion
    ? "AND EXISTS (SELECT 1 FROM eventos WHERE id = ?2 AND estado = 'abierto' AND inscripcion_abierta = 1)"
    : "";
  const sentencias = [
    env.DB.prepare(
      `INSERT INTO participantes (id, evento_id, nombre, nombre_clave, ideas, acceso_hash, clave_publica, clave_privada_cifrada,
         clave_iv, origen, creado)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
       WHERE (SELECT COUNT(*) FROM participantes WHERE evento_id = ?2) < ?12 ${soloAbierto}`,
    ).bind(
      id,
      evento.id,
      datos.nombre,
      clave,
      JSON.stringify(datos.ideas),
      datos.acceso_hash,
      datos.clave_publica,
      datos.clave_privada_cifrada,
      datos.clave_iv,
      porInvitacion ? "invitacion" : "organizador",
      momento,
      N.LIMITES.participantes,
    ),
    ...anulaSorteo(env, evento.id, momento, "AND EXISTS (SELECT 1 FROM participantes WHERE id = ?2)", id),
  ];
  let resultados;
  try {
    resultados = await env.DB.batch(sentencias);
  } catch (err) {
    throw errorDeRestriccion(err, datos.nombre) ?? err;
  }
  if (!resultados[0].meta.changes) {
    const actual = await env.DB.prepare("SELECT estado, inscripcion_abierta FROM eventos WHERE id = ?1").bind(evento.id).first();
    if (!actual) throw noAutorizado();
    if (porInvitacion && actual.estado !== "abierto") throw errorYaSorteado();
    if (porInvitacion && !actual.inscripcion_abierta) throw errorInscripcionCerrada();
    throw errorLleno();
  }
  return { id, anulado: evento.estado === "sorteado" };
}

const errorLleno = () =>
  new ErrorHttp(409, `Este sorteo ya tiene ${N.LIMITES.participantes} personas, que es el máximo.`, {
    codigo: "lleno",
    max: N.LIMITES.participantes,
  });
const errorYaSorteado = () =>
  new ErrorHttp(409, "El sorteo ya está hecho, así que ya no se puede apuntar más gente. Habla con quien lo organiza.", {
    codigo: "ya_sorteado",
  });
const errorInscripcionCerrada = () =>
  new ErrorHttp(409, "La inscripción está cerrada. Si quieres participar, habla con quien organiza el sorteo.", {
    codigo: "inscripcion_cerrada",
  });

async function estadoOrganizador(env, evento, token) {
  const [personas, parejas] = await env.DB.batch([
    env.DB.prepare(
      "SELECT id, nombre, ideas, visto, origen, creado FROM participantes WHERE evento_id = ?1 ORDER BY creado, id",
    ).bind(evento.id),
    env.DB.prepare("SELECT a, b FROM exclusiones WHERE evento_id = ?1 ORDER BY a, b").bind(evento.id),
  ]);
  const participantes = personas.results.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    nIdeas: leeIdeas(p.ideas).length,
    visto: Boolean(p.visto),
    registrado: p.origen === "invitacion",
    origen: p.origen,
    creado: p.creado,
  }));
  const exclusiones = parejas.results.map((r) => [r.a, r.b]);
  let invitacion = null;
  try {
    invitacion = await descifraConToken(token, INFO_INVITACION, evento.invitacion_cifrada);
  } catch {
    invitacion = null;
  }
  return {
    evento: eventoPublico(evento),
    invitacion,
    participantes,
    exclusiones,
    posible:
      participantes.length >= MINIMO_PARTICIPANTES
        ? esPosible(
            participantes.map((p) => p.id),
            exclusiones,
          )
        : null,
    limites: { participantes: N.LIMITES.participantes, minimo: MINIMO_PARTICIPANTES },
  };
}

// ---------- Manejadores ----------

// Comprueba también que D1 responde y tiene las tablas (migraciones aplicadas) y si hay clave de creación.
async function salud(_request, env) {
  let bd = false;
  try {
    await env.DB.prepare("SELECT 1 FROM eventos LIMIT 1").all();
    bd = true;
  } catch {
    bd = false;
  }
  return json({ ok: bd, version: VERSION, bd, creacion: Boolean(env.CLAVE_CREADOR) }, bd ? 200 : 503);
}

async function creaEvento(request, env) {
  if (!env.CLAVE_CREADOR) throw new ErrorHttp(503, "Ahora mismo no se pueden crear sorteos: falta configurar la clave de creación.", { codigo: "sin_clave" });
  const dada = request.headers.get("x-regalo-creador") ?? "";
  if (!(await igualesSeguro(dada, env.CLAVE_CREADOR))) throw new ErrorHttp(401, "La clave de creación no es correcta.", { codigo: "clave_creador" });
  const cuerpo = await leeJson(request);
  const nombre = N.nombreEvento(cuerpo.nombre);
  const fecha = N.fecha(cuerpo.fecha);
  const presupuesto = N.presupuesto(cuerpo.presupuesto);
  const mensaje = N.mensaje(cuerpo.mensaje);
  const grupo = N.grupo(cuerpo.grupo);
  const id = nuevoId(12);
  const organizador = nuevoToken();
  const invitacion = nuevoToken();
  const creado = ahora();
  await env.DB.prepare(
    `INSERT INTO eventos (id, nombre, fecha, presupuesto, mensaje, organizador_hash, invitacion_hash, invitacion_cifrada,
       creado, actualizado, caduca, grupo)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11)`,
  )
    .bind(
      id,
      nombre,
      fecha,
      presupuesto,
      mensaje,
      await sha256Hex(organizador),
      await sha256Hex(invitacion),
      await cifraConToken(organizador, INFO_INVITACION, invitacion),
      creado,
      calculaCaduca(fecha, creado),
      grupo,
    )
    .run();
  return json({ id, organizador, invitacion }, 201);
}

async function verOrganizar(request, env) {
  const { evento, token } = await comoOrganizador(request, env);
  return json(await estadoOrganizador(env, evento, token));
}

async function editaEvento(request, env) {
  const { evento } = await comoOrganizador(request, env);
  const cuerpo = await leeJson(request);
  const cambios = {};
  if ("nombre" in cuerpo) cambios.nombre = N.nombreEvento(cuerpo.nombre);
  if ("fecha" in cuerpo && (cuerpo.fecha || null) !== evento.fecha) cambios.fecha = N.fecha(cuerpo.fecha);
  if ("presupuesto" in cuerpo) cambios.presupuesto = N.presupuesto(cuerpo.presupuesto);
  if ("mensaje" in cuerpo) cambios.mensaje = N.mensaje(cuerpo.mensaje);
  if ("grupo" in cuerpo) cambios.grupo = N.grupo(cuerpo.grupo);
  if ("inscripcion_abierta" in cuerpo) {
    if (typeof cuerpo.inscripcion_abierta !== "boolean") throw new ErrorHttp(400, "«inscripcion_abierta» tiene que ser sí o no.", { codigo: "datos" });
    cambios.inscripcion_abierta = cuerpo.inscripcion_abierta ? 1 : 0;
  }
  if ("fecha" in cambios) cambios.caduca = calculaCaduca(cambios.fecha, evento.creado);
  if (Object.keys(cambios).length) {
    cambios.actualizado = ahora();
    // Las columnas salen de la lista fija de arriba, nunca del cuerpo de la petición.
    const columnas = Object.keys(cambios);
    await env.DB.prepare(`UPDATE eventos SET ${columnas.map((c, i) => `${c} = ?${i + 2}`).join(", ")} WHERE id = ?1`)
      .bind(evento.id, ...columnas.map((c) => cambios[c]))
      .run();
  }
  return json({ ok: true, evento: eventoPublico({ ...evento, ...cambios }) });
}

function sentenciasBorrado(env, condicion, ...parametros) {
  return [
    env.DB.prepare(`DELETE FROM exclusiones WHERE evento_id IN (SELECT id FROM eventos WHERE ${condicion})`).bind(...parametros),
    env.DB.prepare(`DELETE FROM participantes WHERE evento_id IN (SELECT id FROM eventos WHERE ${condicion})`).bind(...parametros),
    env.DB.prepare(`DELETE FROM eventos WHERE ${condicion}`).bind(...parametros),
  ];
}

async function borraEvento(request, env) {
  const { evento } = await comoOrganizador(request, env);
  await env.DB.batch(sentenciasBorrado(env, "id = ?1", evento.id));
  return json({ ok: true });
}

async function anadeParticipante(request, env) {
  const { evento } = await comoOrganizador(request, env);
  const cuerpo = await leeJson(request);
  const datos = { nombre: N.nombrePersona(cuerpo.nombre), ideas: N.ideas(cuerpo.ideas), ...(await clavesDe(cuerpo)) };
  const { id, anulado } = await insertaParticipante(env, evento, datos, { porInvitacion: false });
  return json({ id, sorteo_anulado: anulado }, 201);
}

async function quitaParticipante(request, env, [participanteId]) {
  const { evento } = await comoOrganizador(request, env);
  const existe = await env.DB.prepare("SELECT 1 FROM participantes WHERE id = ?1 AND evento_id = ?2").bind(participanteId, evento.id).first();
  if (!existe) throw new ErrorHttp(404, "Esa persona no está en este sorteo.", { codigo: "persona" });
  await env.DB.batch([
    env.DB.prepare("DELETE FROM exclusiones WHERE evento_id = ?1 AND (a = ?2 OR b = ?2)").bind(evento.id, participanteId),
    env.DB.prepare("DELETE FROM participantes WHERE id = ?2 AND evento_id = ?1").bind(evento.id, participanteId),
    ...anulaSorteo(env, evento.id, ahora()),
  ]);
  return json({ ok: true, sorteo_anulado: evento.estado === "sorteado" });
}

async function nuevoEnlace(request, env, [participanteId]) {
  const { evento } = await comoOrganizador(request, env);
  const cuerpo = await leeJson(request);
  const claves = await clavesDe(cuerpo);
  const existe = await env.DB.prepare("SELECT 1 FROM participantes WHERE id = ?1 AND evento_id = ?2").bind(participanteId, evento.id).first();
  if (!existe) throw new ErrorHttp(404, "Esa persona no está en este sorteo.", { codigo: "persona" });
  try {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE participantes SET acceso_hash = ?3, clave_publica = ?4, clave_privada_cifrada = ?5, clave_iv = ?6,
           origen = 'organizador' WHERE id = ?1 AND evento_id = ?2`,
      ).bind(participanteId, evento.id, claves.acceso_hash, claves.clave_publica, claves.clave_privada_cifrada, claves.clave_iv),
      ...anulaSorteo(env, evento.id, ahora()),
    ]);
  } catch (err) {
    throw errorDeRestriccion(err, "") ?? err;
  }
  return json({ ok: true, sorteo_anulado: evento.estado === "sorteado" });
}

async function guardaExclusiones(request, env) {
  const { evento } = await comoOrganizador(request, env);
  const cuerpo = await leeJson(request);
  const lista = Array.isArray(cuerpo) ? cuerpo : cuerpo.exclusiones;
  if (!Array.isArray(lista)) throw new ErrorHttp(400, "Las exclusiones tienen que ser una lista de parejas.", { codigo: "exclusiones" });
  if (lista.length > N.LIMITES.exclusiones) throw new ErrorHttp(400, `Como mucho se pueden poner ${N.LIMITES.exclusiones} exclusiones.`, { codigo: "exclusiones" });

  const [personas, actuales] = await env.DB.batch([
    env.DB.prepare("SELECT id FROM participantes WHERE evento_id = ?1").bind(evento.id),
    env.DB.prepare("SELECT a, b FROM exclusiones WHERE evento_id = ?1").bind(evento.id),
  ]);
  const ids = personas.results.map((p) => p.id);
  const presentes = new Set(ids);
  const pares = new Map();
  for (const par of lista) {
    if (!Array.isArray(par) || par.length !== 2 || par.some((x) => typeof x !== "string")) {
      throw new ErrorHttp(400, "Cada exclusión tiene que ser una pareja de personas.", { codigo: "exclusiones" });
    }
    const [a, b] = [...par].sort();
    if (a === b) throw new ErrorHttp(400, "Una persona no puede excluirse a sí misma.", { codigo: "exclusiones" });
    if (!presentes.has(a) || !presentes.has(b)) throw new ErrorHttp(400, "Alguna persona de las exclusiones no está en este sorteo.", { codigo: "exclusiones" });
    pares.set(`${a}|${b}`, [a, b]);
  }
  const antes = new Set(actuales.results.map((r) => `${r.a}|${r.b}`));
  const cambiado = antes.size !== pares.size || [...pares.keys()].some((k) => !antes.has(k));
  const nuevas = [...pares.values()];
  if (cambiado) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM exclusiones WHERE evento_id = ?1").bind(evento.id),
      ...nuevas.map(([a, b]) => env.DB.prepare("INSERT INTO exclusiones (evento_id, a, b) VALUES (?1, ?2, ?3)").bind(evento.id, a, b)),
      ...anulaSorteo(env, evento.id, ahora()),
    ]);
  }
  return json({
    ok: true,
    exclusiones: nuevas,
    sorteo_anulado: cambiado && evento.estado === "sorteado",
    posible: ids.length >= MINIMO_PARTICIPANTES ? esPosible(ids, nuevas) : null,
  });
}

async function haceSorteo(request, env) {
  const { evento } = await comoOrganizador(request, env);
  const [personas, parejas] = await env.DB.batch([
    env.DB.prepare("SELECT id, nombre, clave_publica FROM participantes WHERE evento_id = ?1 ORDER BY creado, id").bind(evento.id),
    env.DB.prepare("SELECT a, b FROM exclusiones WHERE evento_id = ?1").bind(evento.id),
  ]);
  const lista = personas.results;
  if (lista.length < MINIMO_PARTICIPANTES) {
    throw new ErrorHttp(409, `Hacen falta al menos ${MINIMO_PARTICIPANTES} personas para hacer el sorteo.`, {
      codigo: "pocos",
      min: MINIMO_PARTICIPANTES,
    });
  }
  const numero = evento.sorteo + 1;
  let sobres;
  {
    // La asignación solo vive aquí, en memoria, mientras se cifra un sobre para cada cual.
    let asignacion;
    try {
      asignacion = sortea(
        lista.map((p) => p.id),
        parejas.results.map((r) => [r.a, r.b]),
        { nombres: new Map(lista.map((p) => [p.id, p.nombre])) },
      );
    } catch (err) {
      if (err instanceof ErrorSorteo) throw new ErrorHttp(409, err.message, { ...err.datos, codigo: err.codigo });
      throw err;
    }
    sobres = await Promise.all(
      lista.map(async (p) => [
        p.id,
        JSON.stringify(await cifraAsignacion(p.clave_publica, evento.id, p.id, { receptor: asignacion.get(p.id), sorteo: numero })),
      ]),
    );
    asignacion.clear();
  }
  const momento = ahora();
  try {
    await env.DB.batch([
      // Si la versión ha cambiado (alguien se ha apuntado, se ha ido o ha cambiado de enlace), el CHECK de estado falla
      // y D1 deshace el lote entero.
      env.DB.prepare(
        `UPDATE eventos SET estado = CASE WHEN version = ?2 THEN 'sorteado' ELSE 'conflicto' END, sorteo = ?3,
           version = version + 1, sorteado_en = ?4, actualizado = ?4 WHERE id = ?1`,
      ).bind(evento.id, evento.version, numero, momento),
      ...sobres.map(([id, sobre]) =>
        env.DB.prepare("UPDATE participantes SET sobre = ?3, visto = 0 WHERE id = ?1 AND evento_id = ?2").bind(id, evento.id, sobre),
      ),
    ]);
  } catch (err) {
    if (String(err?.message).includes("CHECK constraint")) {
      throw new ErrorHttp(409, "Mientras se hacía el sorteo ha cambiado la lista de personas. Vuelve a hacerlo.", { codigo: "conflicto" });
    }
    throw err;
  }
  return json({ ok: true, sorteo: numero, participantes: lista.length });
}

async function rotaInvitacion(request, env) {
  const { evento, token } = await comoOrganizador(request, env);
  const invitacion = nuevoToken();
  await env.DB.prepare("UPDATE eventos SET invitacion_hash = ?2, invitacion_cifrada = ?3, actualizado = ?4 WHERE id = ?1")
    .bind(evento.id, await sha256Hex(invitacion), await cifraConToken(token, INFO_INVITACION, invitacion), ahora())
    .run();
  return json({ invitacion });
}

async function verInvitacion(request, env) {
  const { evento } = await comoInvitado(request, env);
  const { results } = await env.DB.prepare("SELECT nombre FROM participantes WHERE evento_id = ?1 ORDER BY creado, id").bind(evento.id).all();
  return json({
    evento: eventoPublico(evento),
    participantes: results.map((p) => p.nombre),
    plazas: Math.max(0, N.LIMITES.participantes - results.length),
  });
}

async function apuntarse(request, env) {
  const { evento } = await comoInvitado(request, env);
  if (evento.estado !== "abierto") throw errorYaSorteado();
  if (!evento.inscripcion_abierta) throw errorInscripcionCerrada();
  const cuerpo = await leeJson(request);
  const datos = { nombre: N.nombrePersona(cuerpo.nombre), ideas: N.ideas(cuerpo.ideas), ...(await clavesDe(cuerpo)) };
  const { id } = await insertaParticipante(env, evento, datos, { porInvitacion: true });
  return json({ id }, 201);
}

async function verYo(request, env) {
  const { yo, evento } = await comoParticipante(request, env);
  const { results } = await env.DB.prepare("SELECT id, nombre, ideas FROM participantes WHERE evento_id = ?1 ORDER BY creado, id")
    .bind(evento.id)
    .all();
  let sobre = null;
  try {
    sobre = yo.sobre ? JSON.parse(yo.sobre) : null;
  } catch {
    sobre = null;
  }
  return json({
    evento: eventoPublico(evento),
    yo: {
      id: yo.id,
      nombre: yo.nombre,
      ideas: leeIdeas(yo.ideas),
      origen: yo.origen,
      clave_privada_cifrada: yo.clave_privada_cifrada,
      clave_iv: yo.clave_iv,
      sobre,
      visto: Boolean(yo.visto),
    },
    // Todas las personas con sus ideas: cada cual busca la suya en su navegador, sin que el servidor sepa cuál mira.
    participantes: results.map((p) => ({ id: p.id, nombre: p.nombre, ideas: leeIdeas(p.ideas) })),
  });
}

async function guardaIdeas(request, env) {
  const { yo } = await comoParticipante(request, env);
  const cuerpo = await leeJson(request);
  const ideas = N.ideas(cuerpo.ideas);
  await env.DB.prepare("UPDATE participantes SET ideas = ?2 WHERE id = ?1").bind(yo.id, JSON.stringify(ideas)).run();
  return json({ ideas });
}

async function marcaVisto(request, env) {
  const { yo } = await comoParticipante(request, env);
  if (!yo.sobre) throw new ErrorHttp(409, "Todavía no se ha hecho el sorteo.", { codigo: "sin_sorteo" });
  await env.DB.prepare("UPDATE participantes SET visto = 1 WHERE id = ?1").bind(yo.id).run();
  return json({ ok: true });
}

/** Borra los sorteos caducados (y con ellos sus personas y exclusiones). Lo lanza el cron diario. */
export async function limpiaCaducados(env, momento = new Date()) {
  const resultados = await env.DB.batch(sentenciasBorrado(env, "caduca <= ?1", momento.toISOString()));
  return resultados[2].meta.changes;
}

const ID = "([A-Za-z0-9_-]{1,40})";

export const RUTAS = [
  ["GET", "/api/salud", salud],
  ["POST", "/api/eventos", creaEvento],
  ["GET", "/api/organizar", verOrganizar],
  ["PATCH", "/api/organizar", editaEvento],
  ["DELETE", "/api/organizar", borraEvento],
  ["POST", "/api/organizar/participantes", anadeParticipante],
  ["DELETE", `/api/organizar/participantes/${ID}`, quitaParticipante],
  ["POST", `/api/organizar/participantes/${ID}/enlace`, nuevoEnlace],
  ["PUT", "/api/organizar/exclusiones", guardaExclusiones],
  ["POST", "/api/organizar/sorteo", haceSorteo],
  ["POST", "/api/organizar/invitacion", rotaInvitacion],
  ["GET", "/api/invitacion", verInvitacion],
  ["POST", "/api/invitacion", apuntarse],
  ["GET", "/api/yo", verYo],
  ["PUT", "/api/yo/ideas", guardaIdeas],
  ["POST", "/api/yo/visto", marcaVisto],
].map(([metodo, patron, manejador]) => ({ metodo, patron: new RegExp(`^${patron}$`), manejador }));
