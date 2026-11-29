// Motor reutilizado de Inicio, sin datos de la casa. Procedencia y contrato: ORIGEN.md.
import {
  AstroTime, BaryState, Body, C_AUDAY, Equator, HorizonFromVector,
  Libration, MoonPhase, Observer, Refraction, RotateVector, RotationAxis, Rotation_EQJ_HOR, Vector,
} from "./vendor/astronomy-engine-2.1.19/astronomy.mjs";

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const INICIO = Date.UTC(1900, 0, 1);
const FIN = Date.UTC(2101, 0, 1);
const modulo = (x) => ((x % 360) + 360) % 360;
const limitar = (x) => Math.max(-1, Math.min(1, x));

function numero(valor, campo, minimo = -Infinity, maximo = Infinity) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) {
    throw new TypeError(`${campo} debe ser un número finito`);
  }
  if (valor < minimo || valor > maximo) throw new RangeError(`${campo} fuera de rango`);
  return valor;
}

function instanteUTC(fecha) {
  let ms;
  if (fecha instanceof Date) ms = fecha.getTime();
  else if (typeof fecha === "number") ms = fecha;
  else if (typeof fecha === "string") {
    const p = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-](\d{2}):(\d{2}))$/.exec(fecha);
    if (!p) throw new TypeError("fecha debe incluir una hora ISO con Z o desfase explícito");
    const [, a, m, d, h, min, s, , zh = "0", zm = "0"] = p;
    const dias = new Date(Date.UTC(+a, +m, 0)).getUTCDate();
    if (+m < 1 || +m > 12 || +d < 1 || +d > dias || +h > 23 || +min > 59 || +s > 59 || +zh > 23 || +zm > 59) {
      throw new RangeError("fecha contiene una fecha u hora inexistente");
    }
    ms = Date.parse(fecha);
  } else throw new TypeError("fecha debe ser Date, milisegundos Unix o ISO con zona explícita");
  if (!Number.isFinite(ms) || ms < INICIO || ms >= FIN) {
    throw new RangeError("fecha inválida o fuera del intervalo 1900–2100 UTC");
  }
  return new Date(ms);
}

function observadorDe(ubicacion) {
  if (!ubicacion || typeof ubicacion !== "object") throw new TypeError("ubicacion es obligatoria");
  const lat = numero(ubicacion.latitud, "latitud", -90, 90);
  const lon = numero(ubicacion.longitud, "longitud", -180, 180);
  const elevacion = ubicacion.elevacionMetros === undefined ? 0
    : numero(ubicacion.elevacionMetros, "elevacionMetros", -12000, 100000);
  return new Observer(lat, lon, elevacion);
}

function horizontal(vector, rotacion) {
  const h = HorizonFromVector(RotateVector(rotacion, vector), null);
  return { azimut: h.lon, altura: h.lat, visible: h.lat > 0 };
}

// Altura aparente con refracción atmosférica media (Saemundsson, la de JPL Horizons): solo para dibujar Sol y Luna sobre el
// horizonte; las posiciones de referencia (altura, azimut) siguen siendo geométricas.
const aparente = (astro) => ({ ...astro, alturaAparente: astro.altura + Refraction("normal", astro.altura) });

function anguloEnDisco(direccion, centro) {
  const a = centro.altura * RAD, s = direccion.altura * RAD;
  const da = (direccion.azimut - centro.azimut) * RAD;
  // Proyección sobre las tangentes de altura y azimut del disco lunar.
  const arriba = Math.sin(s) * Math.cos(a) - Math.cos(s) * Math.sin(a) * Math.cos(da);
  const derecha = Math.cos(s) * Math.sin(da);
  const indefinido = Math.abs(Math.cos(a)) < 1e-12 || Math.hypot(arriba, derecha) < 1e-12;
  return indefinido ? null : modulo(Math.atan2(derecha, arriba) * DEG);
}

function iluminacion(sol, luna, posicionSol, posicionLuna) {
  const sx = sol.x - luna.x, sy = sol.y - luna.y, sz = sol.z - luna.z;
  const cosFase = limitar(-(sx * luna.x + sy * luna.y + sz * luna.z)
    / (Math.hypot(sx, sy, sz) * Math.hypot(luna.x, luna.y, luna.z)));
  return { fraccionIluminada: (1 + cosFase) / 2, anguloIluminacion: anguloEnDisco(posicionSol, posicionLuna) };
}

function proyectarEstrellas(catalogo, tiempo, rotacion) {
  if (!catalogo || catalogo.epoca !== "J2000.0" || !Array.isArray(catalogo.estrellas)) {
    throw new TypeError("catalogo debe contener epoca J2000.0 y un array estrellas");
  }
  if (catalogo.estrellas.length === 0) return [];
  const ids = new Set();
  const anios = tiempo.tt / 365.25;
  const tierra = BaryState(Body.Earth, tiempo);
  const vx = tierra.vx / C_AUDAY, vy = tierra.vy / C_AUDAY, vz = tierra.vz / C_AUDAY;
  return catalogo.estrellas.map((estrella) => {
    if (!estrella || typeof estrella.id !== "string" || !estrella.id.trim() || ids.has(estrella.id)) {
      throw new TypeError("cada estrella debe tener un id no vacío y único");
    }
    ids.add(estrella.id);
    const ar = numero(estrella.ascensionRecta, "ascensionRecta", 0, 360);
    if (ar === 360) throw new RangeError("ascensionRecta debe ser menor que 360");
    const dec = numero(estrella.declinacion, "declinacion", -90, 90) * RAD;
    const magnitud = numero(estrella.magnitud, "magnitud");
    const pmra = estrella.movimientoRaCosDec === undefined ? 0
      : numero(estrella.movimientoRaCosDec, "movimientoRaCosDec", -1, 1) * RAD;
    const pmdec = estrella.movimientoDec === undefined ? 0
      : numero(estrella.movimientoDec, "movimientoDec", -1, 1) * RAD;
    const sa = Math.sin(ar * RAD), ca = Math.cos(ar * RAD), sd = Math.sin(dec), cd = Math.cos(dec);
    // μα cosδ es desplazamiento sobre la tangente, no dα/dt: no se divide entre cosδ en los polos.
    let x = cd * ca + anios * (-pmra * sa - pmdec * sd * ca);
    let y = cd * sa + anios * (pmra * ca - pmdec * sd * sa);
    let z = sd + anios * pmdec * cd;
    const norma = Math.hypot(x, y, z);
    // Aberración anual de primer orden, como BackdatePosition para estrellas de Astronomy Engine.
    x = x / norma + vx;
    y = y / norma + vy;
    z = z / norma + vz;
    const posicion = horizontal(new Vector(x, y, z, tiempo), rotacion);
    const resultado = { id: estrella.id, ...posicion, magnitud };
    if (estrella.nombre !== undefined) {
      if (typeof estrella.nombre !== "string") throw new TypeError("nombre debe ser texto");
      resultado.nombre = estrella.nombre;
    }
    if (estrella.indiceColor !== undefined) {
      resultado.indiceColor = numero(estrella.indiceColor, "indiceColor");
    }
    return resultado;
  });
}

/**
 * Cielo topocéntrico sin refracción, para un único instante y un observador explícito.
 * Todos los ángulos en grados; azimut norte=0, este=90. No hace I/O ni modifica argumentos.
 * alturaAparente (solo Sol y Luna): altura con la refracción media añadida, para decidir si asoman sobre el horizonte.
 * anguloIluminacion: desde arriba local, horario hacia azimut creciente; null si es indefinido.
 * anguloPolo: misma convención, para el norte lunar. libracion: latitud/longitud subterrestres geocéntricas de la textura.
 * elongacion: longitud eclíptica Luna−Sol [0,360), no separación angular sobre la esfera.
 * Las estrellas y los astros bajo el horizonte se devuelven con altura negativa y visible=false.
 */
export function calcularCielo(fecha, ubicacion, catalogo) {
  const instante = instanteUTC(fecha);
  const tiempo = new AstroTime(instante);
  const observador = observadorDe(ubicacion);
  const rotacion = Rotation_EQJ_HOR(tiempo, observador);
  const solVector = Equator(Body.Sun, tiempo, observador, false, true).vec;
  const lunaVector = Equator(Body.Moon, tiempo, observador, false, true).vec;
  const sol = horizontal(solVector, rotacion);
  const luna = horizontal(lunaVector, rotacion);
  const elongacion = MoonPhase(tiempo);
  const libracion = Libration(tiempo);
  const polo = horizontal(RotationAxis(Body.Moon, tiempo).north, rotacion);
  return {
    instante: instante.toISOString(),
    sol: aparente(sol),
    luna: {
      ...aparente(luna),
      ...iluminacion(solVector, lunaVector, sol, luna),
      anguloPolo: anguloEnDisco(polo, luna),
      libracion: { latitud: libracion.elat, longitud: libracion.elon },
      elongacion,
      creciente: elongacion < 180,
    },
    estrellas: proyectarEstrellas(catalogo, tiempo, rotacion),
  };
}
