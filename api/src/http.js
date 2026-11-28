// Utilidades HTTP del Worker: respuestas JSON, cabeceras de seguridad, CORS con lista de orígenes y lectura del cuerpo
// con límite de tamaño.

export const LIMITE_CUERPO = 32 * 1024;

export const CABECERAS_PERMITIDAS = [
  "content-type",
  "x-regalo-creador",
  "x-regalo-organizador",
  "x-regalo-invitacion",
  "x-regalo-acceso",
];

const METODOS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";

export class ErrorHttp extends Error {
  constructor(estado, mensaje, extra) {
    super(mensaje);
    this.name = "ErrorHttp";
    this.estado = estado;
    this.extra = extra;
  }
}

export const noAutorizado = () => new ErrorHttp(401, "Este enlace no es válido o ha caducado.", { codigo: "enlace" });

export function json(datos, estado = 200) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export function error(estado, mensaje, extra) {
  // «error» va en castellano; «codigo» (y sus parámetros) sirve para que la web lo muestre en el idioma elegido.
  return json({ error: mensaje, ...extra }, estado);
}

export function origenesPermitidos(env) {
  return String(env.ORIGENES || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

/** Añade a cualquier respuesta las cabeceras de seguridad y, si el origen está permitido, las de CORS. */
export function conCabeceras(respuesta, origen, permitido) {
  const r = new Response(respuesta.body, respuesta);
  const h = r.headers;
  h.set("cache-control", "no-store");
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "no-referrer");
  h.set("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
  h.set("cross-origin-resource-policy", "cross-origin");
  h.append("vary", "Origin");
  if (origen && permitido) h.set("access-control-allow-origin", origen);
  return r;
}

export function preflight(origen, permitido) {
  if (!permitido) return error(403, "Origen no permitido.", { codigo: "origen" });
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-methods": METODOS,
      "access-control-allow-headers": CABECERAS_PERMITIDAS.join(", "),
      "access-control-max-age": "600",
    },
  });
}

/** Lee el cuerpo JSON sin pasar de LIMITE_CUERPO bytes, aunque no venga Content-Length. */
export async function leeJson(request) {
  const tipo = request.headers.get("content-type") || "";
  if (!/^application\/json\s*(;|$)/i.test(tipo)) throw new ErrorHttp(415, "La petición tiene que ir en JSON.", { codigo: "peticion" });
  const declarada = Number(request.headers.get("content-length"));
  if (declarada > LIMITE_CUERPO) throw new ErrorHttp(413, "La petición es demasiado grande.", { codigo: "grande" });
  if (!request.body) throw new ErrorHttp(400, "Falta el contenido de la petición.", { codigo: "peticion" });
  const lector = request.body.getReader();
  const trozos = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_CUERPO) {
      await lector.cancel().catch(() => {});
      throw new ErrorHttp(413, "La petición es demasiado grande.", { codigo: "grande" });
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(total);
  let desplazamiento = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, desplazamiento);
    desplazamiento += trozo.byteLength;
  }
  try {
    const datos = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (datos === null || typeof datos !== "object") throw new Error();
    return datos;
  } catch {
    throw new ErrorHttp(400, "El contenido de la petición no es JSON válido.", { codigo: "peticion" });
  }
}
