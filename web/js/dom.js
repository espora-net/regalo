// Utilidades de la interfaz: crear nodos sin innerHTML, textos traducibles, enlaces seguros dentro de las ideas,
// cajas de enlace con copiar/compartir, avisos para lectores de pantalla y el diálogo de confirmación.

import { T, TE, esMarca, idioma, resuelve, t, vincula } from "./idioma.js";

const SVG = "http://www.w3.org/2000/svg";
const PROPIEDADES = new Set(["value", "checked", "selected", "disabled", "hidden", "required", "readOnly", "multiple"]);

function anade(el, hijos) {
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    if (esMarca(hijo)) el.append(vincula(document.createTextNode(""), (n) => (n.data = resuelve(hijo))));
    else el.append(hijo instanceof Node ? hijo : String(hijo));
  }
}

/** h("p", {class: "nota"}, T("clave"), " ", nombre): los textos marcados se traducen; el resto va tal cual (texto). */
export function h(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(props ?? {})) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (clave === "class") el.className = valor;
    else if (clave.startsWith("on") && typeof valor === "function") el.addEventListener(clave.slice(2), valor);
    else if (PROPIEDADES.has(clave)) el[clave] = valor;
    else if (esMarca(valor)) vincula(el, (n) => n.setAttribute(clave, resuelve(valor)));
    else el.setAttribute(clave, valor === true ? "" : String(valor));
  }
  anade(el, hijos);
  return el;
}

/** Cambia el contenido de un nodo por un texto traducible. */
export function ponTexto(el, ...hijos) {
  el.replaceChildren();
  anade(el, hijos);
  return el;
}

export function svg(viewBox, clase, hijos) {
  const raiz = document.createElementNS(SVG, "svg");
  raiz.setAttribute("viewBox", viewBox);
  raiz.setAttribute("aria-hidden", "true");
  raiz.setAttribute("focusable", "false");
  if (clase) raiz.setAttribute("class", clase);
  for (const [etiqueta, atributos] of hijos) {
    const nodo = document.createElementNS(SVG, etiqueta);
    for (const [k, v] of Object.entries(atributos)) nodo.setAttribute(k, v);
    raiz.append(nodo);
  }
  return raiz;
}

/** La espora (el punto central con dos coronas de puntos), la misma marca que en el resto de espora. */
export function espora(clase = "espora") {
  const corona = [[16, 7.5], [22, 10], [24.5, 16], [22, 22], [16, 24.5], [10, 22], [7.5, 16], [10, 10]];
  const esporas = [[19.6, 3.6], [28.4, 12.4], [28.4, 19.6], [19.6, 28.4], [12.4, 28.4], [3.6, 19.6], [3.6, 12.4], [12.4, 3.6]];
  return svg("0 0 32 32", clase, [
    ["circle", { cx: 16, cy: 16, r: 3.4 }],
    ...corona.map(([cx, cy]) => ["circle", { cx, cy, r: 1.7, opacity: 0.85 }]),
    ...esporas.map(([cx, cy]) => ["circle", { cx, cy, r: 1, opacity: 0.55 }]),
  ]);
}

/** Sobre dibujado con CSS (decorativo): fondo, carta, bolsillo con «Para…», solapa y lacre. */
export function sobre(para, { lacre = true, clase = "" } = {}) {
  return h(
    "div",
    { class: `sobre ${clase}`.trim(), "aria-hidden": "true" },
    h("div", { class: "sobre-fondo" }),
    h("div", { class: "sobre-papel" }),
    h("div", { class: "sobre-frente" }, para ? h("span", { class: "sobre-para" }, para) : null),
    h("div", { class: "sobre-solapa" }),
    lacre ? h("div", { class: "lacre" }, espora("espora-lacre")) : h("div", { class: "lacre-hueco" }),
  );
}

// ---------- Textos de la gente ----------

const URL_EN_TEXTO = /\bhttps?:\/\/[^\s<>"']+/gi;

/** Texto con los enlaces http(s) convertidos en <a> (creados con el DOM, nunca con HTML). */
export function textoConEnlaces(texto) {
  const trozos = [];
  let ultimo = 0;
  for (const encaje of texto.matchAll(URL_EN_TEXTO)) {
    let url = encaje[0];
    const sobra = /[.,;:!?)\]»”'"]+$/.exec(url);
    if (sobra) url = url.slice(0, -sobra[0].length);
    let valida = null;
    try {
      valida = new URL(url);
    } catch {
      valida = null;
    }
    if (!valida || !/^https?:$/.test(valida.protocol)) continue;
    trozos.push(texto.slice(ultimo, encaje.index));
    trozos.push(h("a", { href: valida.href, rel: "noopener noreferrer nofollow", target: "_blank" }, url));
    ultimo = encaje.index + url.length;
  }
  trozos.push(texto.slice(ultimo));
  return trozos.filter((x) => x !== "");
}

export function listaIdeas(ideas, vacio) {
  if (!ideas.length) return h("p", { class: "nota" }, vacio);
  return h("ul", { class: "ideas" }, ideas.map((idea) => h("li", {}, textoConEnlaces(idea))));
}

// ---------- Fechas ----------

const LOCALES = { es: "es-ES", en: "en-GB" };

export function fechaLarga(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat(LOCALES[idioma()], { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    Date.parse(`${iso}T00:00:00Z`),
  );
}

export function fechaCorta(instante) {
  if (!instante) return "";
  return new Intl.DateTimeFormat(LOCALES[idioma()], { day: "numeric", month: "long" }).format(Date.parse(instante));
}

/** Grupo, fecha, presupuesto y mensaje de quien organiza. */
export function fichaEvento(evento) {
  const filas = [];
  if (evento.grupo) filas.push(h("div", {}, h("dt", {}, T("evento.grupo")), h("dd", {}, T(`grupo.${evento.grupo}`))));
  if (evento.fecha) filas.push(h("div", {}, h("dt", {}, T("evento.fecha")), h("dd", {}, T("evento.fecha_valor", { fecha: () => fechaLarga(evento.fecha) }))));
  if (evento.presupuesto) filas.push(h("div", {}, h("dt", {}, T("evento.presupuesto")), h("dd", {}, evento.presupuesto)));
  return [
    filas.length ? h("dl", { class: "ficha" }, filas) : null,
    evento.mensaje
      ? h("blockquote", { class: "mensaje" }, h("p", {}, textoConEnlaces(evento.mensaje)), h("cite", {}, T("evento.mensaje_de")))
      : null,
  ];
}

// ---------- Avisos ----------

let temporizador;

/** Aviso breve, visible y leído por los lectores de pantalla. */
export function anuncia(texto, tipo = "bien") {
  const zona = document.getElementById("avisos");
  if (!zona) return;
  clearTimeout(temporizador);
  zona.className = `avisos ${tipo}`;
  ponTexto(zona, texto);
  zona.hidden = false;
  temporizador = setTimeout(() => {
    zona.hidden = true;
    zona.replaceChildren();
  }, 5000);
}

/** Zona de error de un formulario (role=alert): la rellena o la esconde. */
export function zonaError() {
  const p = h("p", { class: "error", role: "alert", hidden: true });
  return {
    nodo: p,
    muestra(err) {
      ponTexto(p, esMarca(err) ? err : TE(err));
      p.hidden = false;
    },
    limpia() {
      p.hidden = true;
      p.replaceChildren();
    },
  };
}

/** Marca un botón como ocupado mientras dura una promesa. */
export async function ocupado(boton, accion) {
  boton.disabled = true;
  boton.setAttribute("aria-busy", "true");
  try {
    return await accion();
  } finally {
    boton.disabled = false;
    boton.removeAttribute("aria-busy");
  }
}

// ---------- Formularios ----------

let contador = 0;
export const nuevoId = (prefijo = "c") => `${prefijo}-${++contador}`;

/**
 * Un campo con su etiqueta y su ayuda: devuelve {nodo, control}.
 * @param {{etiqueta, tipo?, nombre?, valor?, max?, obligatorio?, ayuda?, multilinea?, autocomplete?, placeholder?, filas?}} o
 */
export function campo(o) {
  const id = nuevoId("campo");
  const ayudaId = o.ayuda ? `${id}-ayuda` : undefined;
  const comunes = {
    id,
    name: o.nombre,
    required: o.obligatorio || undefined,
    "aria-describedby": ayudaId,
    autocomplete: o.autocomplete ?? "off",
    placeholder: o.placeholder,
  };
  const control = o.multilinea
    ? h("textarea", { ...comunes, rows: o.filas ?? 4, maxlength: o.maxTotal, value: o.valor ?? "" })
    : h("input", { ...comunes, type: o.tipo ?? "text", maxlength: o.max, value: o.valor ?? "", spellcheck: o.tipo === "password" ? "false" : undefined });
  const nodo = h(
    "div",
    { class: "campo" },
    h("label", { for: id }, o.etiqueta, o.opcional ? h("span", { class: "opcional" }, " ", T("comun.opcional")) : null),
    control,
    o.ayuda ? h("p", { class: "ayuda", id: ayudaId }, o.ayuda) : null,
  );
  return { nodo, control };
}

/** Campo de ideas: una por línea, con contador. */
export function campoIdeas({ valor = [], etiqueta = T("ideas.etiqueta"), ayuda = T("ideas.ayuda") } = {}) {
  const { nodo, control } = campo({ etiqueta, ayuda, multilinea: true, filas: 5, valor: valor.join("\n"), nombre: "ideas", opcional: true });
  control.classList.add("ideas-texto");
  const cuenta = h("p", { class: "cuenta nota", "aria-live": "polite" });
  const actualiza = () => {
    const n = control.value.split("\n").filter((l) => l.trim()).length;
    ponTexto(cuenta, T("ideas.cuenta", { n, max: 12 }));
    cuenta.classList.toggle("aviso", n > 12);
  };
  control.addEventListener("input", actualiza);
  actualiza();
  nodo.append(cuenta);
  return { nodo, control };
}

// ---------- Enlaces ----------

export const enlaceDe = (tipo, token) => `${location.origin}${location.pathname}#${tipo}=${token}`;

async function copia(texto, entrada) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    entrada.focus();
    entrada.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}

/**
 * Caja con un enlace: campo de solo lectura, «Copiar» y, si el navegador sabe, «Compartir».
 * @param {{etiqueta, url, ayuda?, compartir?: {titulo, texto}, clase?}} o
 */
export function cajaEnlace(o) {
  const id = nuevoId("enlace");
  const entrada = h("input", { id, type: "text", readOnly: true, value: o.url, class: "enlace", spellcheck: "false", "aria-describedby": o.ayuda ? `${id}-ayuda` : undefined });
  entrada.addEventListener("focus", () => entrada.select());
  const copiar = h("button", { type: "button", class: "secundario" }, T("enlace.copiar"));
  copiar.addEventListener("click", async () => {
    if (await copia(o.url, entrada)) anuncia(T("enlace.copiado"));
    else anuncia(T("enlace.no_copiado"), "aviso");
  });
  const botones = [copiar];
  if (typeof navigator.share === "function") {
    const compartir = h("button", { type: "button", class: "secundario" }, T("enlace.compartir"));
    compartir.addEventListener("click", async () => {
      try {
        await navigator.share({ title: o.compartir ? resuelve(o.compartir.titulo) : "Regalo", text: o.compartir ? resuelve(o.compartir.texto) : undefined, url: o.url });
      } catch (err) {
        if (err?.name !== "AbortError") anuncia(T("enlace.no_compartido"), "aviso");
      }
    });
    botones.push(compartir);
  }
  return h(
    "div",
    { class: `caja-enlace ${o.clase ?? ""}`.trim() },
    h("label", { for: id }, o.etiqueta),
    h("div", { class: "fila-enlace" }, entrada, h("div", { class: "botones" }, botones)),
    o.ayuda ? h("p", { class: "ayuda", id: `${id}-ayuda` }, o.ayuda) : null,
  );
}

// ---------- Confirmación ----------

/** Diálogo modal de confirmación. Devuelve true si se acepta. */
export function confirma({ titulo, texto, si, peligro = false }) {
  const dialogo = document.getElementById("dialogo");
  ponTexto(dialogo.querySelector("#dialogo-titulo"), titulo);
  const cuerpo = dialogo.querySelector("#dialogo-texto");
  cuerpo.replaceChildren(...[texto].flat().map((parrafo) => h("p", {}, parrafo)));
  const aceptar = dialogo.querySelector("[data-respuesta='si']");
  const cancelar = dialogo.querySelector("[data-respuesta='no']");
  ponTexto(aceptar, si ?? T("comun.aceptar"));
  aceptar.classList.toggle("peligro", peligro);
  return new Promise((resolver) => {
    const cierra = (respuesta) => {
      aceptar.removeEventListener("click", alAceptar);
      cancelar.removeEventListener("click", alCancelar);
      dialogo.removeEventListener("cancel", alCancelar);
      dialogo.close();
      resolver(respuesta);
    };
    const alAceptar = () => cierra(true);
    const alCancelar = (e) => {
      e?.preventDefault();
      cierra(false);
    };
    aceptar.addEventListener("click", alAceptar);
    cancelar.addEventListener("click", alCancelar);
    dialogo.addEventListener("cancel", alCancelar);
    dialogo.showModal();
    cancelar.focus();
  });
}

export { T, t };
