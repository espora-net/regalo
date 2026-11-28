// El sorteo del amigo invisible: una permutación sin puntos fijos (nadie se regala a sí mismo) que respeta las
// exclusiones (parejas que no se regalan entre sí, en los dos sentidos). Común al navegador, al Worker y a las pruebas.
//
// Método: primero muestreo por rechazo (permutaciones uniformes con crypto.getRandomValues hasta dar con una válida),
// que reparte con probabilidad uniforme entre todas las asignaciones válidas. Si las exclusiones son tan apretadas que
// eso no encuentra nada en unos cientos de intentos, se construye la asignación con un retroceso aleatorio que solo
// acepta cada paso si lo que queda sigue teniendo solución (emparejamiento bipartito perfecto), así que nunca se atasca.

export const MINIMO_PARTICIPANTES = 3;

export class ErrorSorteo extends Error {
  constructor(mensaje, codigo, datos = {}) {
    super(mensaje);
    this.name = "ErrorSorteo";
    this.codigo = codigo;
    this.datos = datos;
  }
}

const reserva = new Uint32Array(64);
let posicion = reserva.length;

function siguiente32() {
  if (posicion >= reserva.length) {
    globalThis.crypto.getRandomValues(reserva);
    posicion = 0;
  }
  return reserva[posicion++];
}

/** Entero uniforme en [0, n), sin sesgo de módulo. */
export function enteroAleatorio(n) {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError("n fuera de rango");
  const limite = 2 ** 32 - (2 ** 32 % n);
  let x;
  do x = siguiente32(); while (x >= limite);
  return x % n;
}

/** Fisher–Yates con azar criptográfico. Devuelve una copia. */
export function baraja(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = enteroAleatorio(i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function compruebaDatos(ids, exclusiones) {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !id)) throw new TypeError("ids no válidos");
  const conjunto = new Set(ids);
  if (conjunto.size !== ids.length) throw new TypeError("ids repetidos");
  if (!Array.isArray(exclusiones)) throw new TypeError("exclusiones no válidas");
  for (const par of exclusiones) {
    if (!Array.isArray(par) || par.length !== 2 || par[0] === par[1] || !conjunto.has(par[0]) || !conjunto.has(par[1])) {
      throw new TypeError("exclusión no válida");
    }
  }
}

/** A quién puede regalar cada cual: todos menos a sí mismo y menos sus exclusiones (simétricas). */
export function tablaPermitidos(ids, exclusiones = []) {
  const prohibidos = new Map(ids.map((id) => [id, new Set([id])]));
  for (const [a, b] of exclusiones) {
    prohibidos.get(a).add(b);
    prohibidos.get(b).add(a);
  }
  return new Map(ids.map((id) => [id, new Set(ids.filter((otro) => !prohibidos.get(id).has(otro)))]));
}

/** ¿Pueden los donantes quedarse cada uno con un receptor distinto de entre los libres? (algoritmo de Kuhn) */
function hayEmparejamiento(donantes, libres, permitidos) {
  const pareja = new Map();
  const intenta = (donante, vistos) => {
    for (const receptor of permitidos.get(donante)) {
      if (!libres.has(receptor) || vistos.has(receptor)) continue;
      vistos.add(receptor);
      if (!pareja.has(receptor) || intenta(pareja.get(receptor), vistos)) {
        pareja.set(receptor, donante);
        return true;
      }
    }
    return false;
  };
  return donantes.every((donante) => intenta(donante, new Set()));
}

function errorImposible(ids, permitidos, nombres) {
  const sinOpcion = ids.find((id) => permitidos.get(id).size === 0);
  if (sinOpcion && nombres?.get(sinOpcion)) {
    return new ErrorSorteo(
      `Con estas exclusiones, ${nombres.get(sinOpcion)} no puede regalar a nadie. Quita alguna exclusión y vuelve a intentarlo.`,
      "imposible",
      { nombre: nombres.get(sinOpcion) },
    );
  }
  return new ErrorSorteo(
    "Con estas exclusiones no hay forma de hacer el sorteo. Quita alguna exclusión y vuelve a intentarlo.",
    "imposible",
  );
}

/** ¿Tiene solución el sorteo con estas personas y exclusiones? */
export function esPosible(ids, exclusiones = []) {
  compruebaDatos(ids, exclusiones);
  if (ids.length < MINIMO_PARTICIPANTES) return false;
  return hayEmparejamiento(ids, new Set(ids), tablaPermitidos(ids, exclusiones));
}

/**
 * Hace el sorteo. Devuelve un Map donante → receptor.
 * @param {string[]} ids participantes
 * @param {[string, string][]} exclusiones parejas que no se regalan entre sí
 * @param {{intentos?: number, nombres?: Map<string, string>}} opciones
 */
export function sortea(ids, exclusiones = [], { intentos = 300, nombres } = {}) {
  compruebaDatos(ids, exclusiones);
  if (ids.length < MINIMO_PARTICIPANTES) {
    throw new ErrorSorteo(`Hacen falta al menos ${MINIMO_PARTICIPANTES} personas para hacer el sorteo.`, "pocos", {
      min: MINIMO_PARTICIPANTES,
    });
  }
  const permitidos = tablaPermitidos(ids, exclusiones);
  if (!hayEmparejamiento(ids, new Set(ids), permitidos)) throw errorImposible(ids, permitidos, nombres);

  for (let intento = 0; intento < intentos; intento++) {
    const receptores = baraja(ids);
    if (ids.every((donante, i) => permitidos.get(donante).has(receptores[i]))) {
      return new Map(ids.map((donante, i) => [donante, receptores[i]]));
    }
  }

  const asignacion = new Map();
  const libres = new Set(ids);
  const pendientes = baraja(ids);
  while (pendientes.length) {
    let indice = 0;
    let menor = Infinity;
    pendientes.forEach((donante, i) => {
      let opciones = 0;
      for (const receptor of permitidos.get(donante)) if (libres.has(receptor)) opciones++;
      if (opciones < menor) {
        menor = opciones;
        indice = i;
      }
    });
    const [donante] = pendientes.splice(indice, 1);
    let elegido;
    for (const receptor of baraja([...permitidos.get(donante)].filter((r) => libres.has(r)))) {
      libres.delete(receptor);
      if (hayEmparejamiento(pendientes, libres, permitidos)) {
        elegido = receptor;
        break;
      }
      libres.add(receptor);
    }
    if (elegido === undefined) throw errorImposible(ids, permitidos, nombres);
    asignacion.set(donante, elegido);
  }
  return asignacion;
}

/** Comprueba una asignación (Map u objeto donante → receptor): permutación, sin autorregalos y sin exclusiones. */
export function esAsignacionValida(ids, asignacion, exclusiones = []) {
  const mapa = asignacion instanceof Map ? asignacion : new Map(Object.entries(asignacion));
  if (mapa.size !== ids.length) return false;
  const permitidos = tablaPermitidos(ids, exclusiones);
  const recibidos = new Set();
  for (const donante of ids) {
    const receptor = mapa.get(donante);
    if (!permitidos.get(donante).has(receptor) || recibidos.has(receptor)) return false;
    recibidos.add(receptor);
  }
  return recibidos.size === ids.length;
}
