// Llamadas a la API. Los tokens van siempre en cabeceras (nunca en la URL), sin cookies ni caché.

import { API } from "../config.js";

export class ErrorApi extends Error {
  constructor(estado, datos = {}) {
    super(typeof datos.error === "string" ? datos.error : `HTTP ${estado}`);
    this.name = "ErrorApi";
    this.estado = estado;
    this.codigo = datos.codigo ?? (estado === 0 ? "red" : undefined);
    this.datos = datos;
  }
}

async function llama(metodo, ruta, { cuerpo, cabeceras = {} } = {}) {
  const headers = { ...cabeceras };
  if (cuerpo !== undefined) headers["content-type"] = "application/json";
  let respuesta;
  try {
    respuesta = await fetch(API + ruta, {
      method: metodo,
      headers,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new ErrorApi(0, { codigo: err?.name === "TimeoutError" ? "tiempo" : "red" });
  }
  let datos = {};
  try {
    datos = await respuesta.json();
  } catch {
    datos = {};
  }
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, datos && typeof datos === "object" ? datos : {});
  return datos;
}

const org = (token) => ({ "x-regalo-organizador": token });
const inv = (token) => ({ "x-regalo-invitacion": token });
const acc = (token) => ({ "x-regalo-acceso": token });

export const api = {
  creaEvento: (clave, cuerpo) => llama("POST", "/api/eventos", { cabeceras: { "x-regalo-creador": clave }, cuerpo }),

  organizar: (token) => llama("GET", "/api/organizar", { cabeceras: org(token) }),
  editaEvento: (token, cuerpo) => llama("PATCH", "/api/organizar", { cabeceras: org(token), cuerpo }),
  borraEvento: (token) => llama("DELETE", "/api/organizar", { cabeceras: org(token) }),
  anadeParticipante: (token, cuerpo) => llama("POST", "/api/organizar/participantes", { cabeceras: org(token), cuerpo }),
  quitaParticipante: (token, id) => llama("DELETE", `/api/organizar/participantes/${encodeURIComponent(id)}`, { cabeceras: org(token) }),
  nuevoEnlace: (token, id, cuerpo) =>
    llama("POST", `/api/organizar/participantes/${encodeURIComponent(id)}/enlace`, { cabeceras: org(token), cuerpo }),
  guardaExclusiones: (token, exclusiones) => llama("PUT", "/api/organizar/exclusiones", { cabeceras: org(token), cuerpo: { exclusiones } }),
  sortea: (token) => llama("POST", "/api/organizar/sorteo", { cabeceras: org(token) }),
  rotaInvitacion: (token) => llama("POST", "/api/organizar/invitacion", { cabeceras: org(token) }),

  invitacion: (token) => llama("GET", "/api/invitacion", { cabeceras: inv(token) }),
  apuntarse: (token, cuerpo) => llama("POST", "/api/invitacion", { cabeceras: inv(token), cuerpo }),

  yo: (acceso) => llama("GET", "/api/yo", { cabeceras: acc(acceso) }),
  guardaIdeas: (acceso, ideas) => llama("PUT", "/api/yo/ideas", { cabeceras: acc(acceso), cuerpo: { ideas } }),
  visto: (acceso) => llama("POST", "/api/yo/visto", { cabeceras: acc(acceso) }),
};
