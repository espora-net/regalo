// Regalo · API del amigo invisible (Cloudflare Worker + D1).

import { ErrorDatos } from "../../web/js/normaliza.js";
import { ErrorHttp, conCabeceras, error, origenesPermitidos, preflight } from "./http.js";
import { RUTAS, limpiaCaducados } from "./rutas.js";

async function enruta(request, env) {
  const { pathname } = new URL(request.url);
  let metodosDeLaRuta = [];
  for (const ruta of RUTAS) {
    const encaje = ruta.patron.exec(pathname);
    if (!encaje) continue;
    if (ruta.metodo === request.method) return ruta.manejador(request, env, encaje.slice(1));
    metodosDeLaRuta.push(ruta.metodo);
  }
  if (metodosDeLaRuta.length) {
    const respuesta = error(405, "Método no permitido.", { codigo: "metodo" });
    respuesta.headers.set("allow", [...metodosDeLaRuta, "OPTIONS"].join(", "));
    return respuesta;
  }
  return error(404, "No existe.", { codigo: "no_existe" });
}

function respuestaDeError(err) {
  if (err instanceof ErrorHttp) return error(err.estado, err.message, err.extra);
  if (err instanceof ErrorDatos) return error(400, err.message, { ...err.datos, codigo: err.codigo });
  // Solo el tipo y el mensaje: nunca cabeceras, cuerpos ni datos del sorteo.
  console.error("Error interno:", err?.name, String(err?.message ?? "").slice(0, 300));
  return error(500, "Algo ha fallado en el servidor. Inténtalo de nuevo dentro de un rato.", { codigo: "interno" });
}

export async function atiende(request, env) {
  const origen = request.headers.get("origin");
  const permitido = !origen || origenesPermitidos(env).includes(origen);
  let respuesta;
  try {
    if (!permitido) respuesta = error(403, "Origen no permitido.", { codigo: "origen" });
    else if (request.method === "OPTIONS") respuesta = preflight(origen, permitido);
    else respuesta = await enruta(request, env);
  } catch (err) {
    respuesta = respuestaDeError(err);
  }
  return conCabeceras(respuesta, origen, permitido);
}

export default {
  fetch: (request, env) => atiende(request, env),

  async scheduled(controlador, env) {
    const borrados = await limpiaCaducados(env, new Date(controlador.scheduledTime));
    console.log(`Limpieza: ${borrados} sorteo(s) caducado(s) borrado(s).`);
  },
};
