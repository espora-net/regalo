// Lo que se recuerda en este navegador: los enlaces de los sorteos abiertos aquí (para «Mis sorteos en este
// dispositivo») y, si se pide, la clave de creación solo mientras dure la pestaña. Nada de esto sale del navegador.

const CLAVE = "regalo:v1";
const CLAVE_CREADOR = "regalo:clave-creador";
const MAXIMO = 30;

function lee() {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE) ?? "null");
    if (datos && Array.isArray(datos.sorteos)) return datos;
  } catch {
    // Datos rotos o almacenamiento no disponible: se empieza de cero.
  }
  return { sorteos: [] };
}

function escribe(datos) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(datos));
    return true;
  } catch {
    return false;
  }
}

/** Sorteos recordados: [{tipo: "o"|"p", token, evento, nombre, persona?, guardado}], los más recientes primero. */
export const misSorteos = () => lee().sorteos.filter((e) => e && (e.tipo === "o" || e.tipo === "p") && typeof e.token === "string");

export function recuerda(entrada) {
  const datos = lee();
  const anterior = datos.sorteos.find((e) => e.token === entrada.token);
  datos.sorteos = [{ ...anterior, ...entrada, guardado: new Date().toISOString() }, ...datos.sorteos.filter((e) => e.token !== entrada.token)].slice(0, MAXIMO);
  return escribe(datos);
}

export function olvida(token) {
  const datos = lee();
  datos.sorteos = datos.sorteos.filter((e) => e.token !== token);
  escribe(datos);
}

/** Al borrar un sorteo se olvidan todos sus enlaces guardados aquí. */
export function olvidaEvento(evento) {
  const datos = lee();
  datos.sorteos = datos.sorteos.filter((e) => e.evento !== evento);
  escribe(datos);
}

export const claveCreador = {
  lee() {
    try {
      return sessionStorage.getItem(CLAVE_CREADOR) ?? "";
    } catch {
      return "";
    }
  },
  guarda(clave) {
    try {
      sessionStorage.setItem(CLAVE_CREADOR, clave);
    } catch {
      // Sin sessionStorage no se recuerda.
    }
  },
  borra() {
    try {
      sessionStorage.removeItem(CLAVE_CREADOR);
    } catch {
      // Nada que borrar.
    }
  },
};
