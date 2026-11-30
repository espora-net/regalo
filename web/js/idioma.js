// Idiomas de la web: castellano (por defecto) e inglés. Los textos están en textos.js; aquí se elige el idioma, se
// rellenan los parámetros y se vuelven a escribir en su sitio todos los textos de la página al cambiar de idioma (sin
// volver a pintar la vista, así no se pierde lo que se esté escribiendo). Lo que escribe la gente no se traduce.

import { TEXTOS } from "./textos.js";

export const IDIOMAS = ["es", "en"];
const CLAVE = "regalo:idioma";
const MARCA = Symbol("texto");

let actual = "es";
let titulo = null;
const vivos = new Set();

/** Idioma elegido a mano (guardado) o, si no hay, el del navegador: inglés si lo prefiere, si no castellano. */
export function idiomaInicial({ guardado, navegador } = {}) {
  if (IDIOMAS.includes(guardado)) return guardado;
  const preferido = String(navegador ?? "").toLowerCase();
  return preferido === "en" || preferido.startsWith("en-") ? "en" : "es";
}

export const idioma = () => actual;

/** Texto marcado para traducir: se resuelve al pintarlo y otra vez cada vez que cambia el idioma. */
export const T = (clave, params) => ({ [MARCA]: true, clave, params });
/** Texto calculado (fechas, errores…), también se recalcula al cambiar de idioma. */
export const TF = (funcion) => ({ [MARCA]: true, funcion });
export const esMarca = (valor) => Boolean(valor && typeof valor === "object" && valor[MARCA]);
export const resuelve = (valor, lengua = actual) =>
  esMarca(valor) ? (valor.funcion ? valor.funcion() : t(valor.clave, valor.params, lengua)) : String(valor);

/**
 * Traduce una clave. Los parámetros van entre llaves: «Hola, {nombre}». Un valor con formas {one, other} se elige
 * con el parámetro n. Un parámetro puede ser otro texto marcado o una función.
 */
export function t(clave, params = {}, lengua = actual) {
  let valor = TEXTOS[lengua]?.[clave] ?? TEXTOS.es[clave];
  if (valor === undefined) return clave;
  if (typeof valor === "object") valor = valor[new Intl.PluralRules(lengua).select(Number(params.n))] ?? valor.other;
  return valor.replace(/\{(\w+)\}/g, (_, nombre) => {
    let parametro = params?.[nombre];
    if (typeof parametro === "function") parametro = parametro();
    else if (esMarca(parametro)) parametro = resuelve(parametro, lengua);
    return parametro ?? "";
  });
}

/** Ata un nodo a un texto: lo escribe ya y lo reescribe al cambiar de idioma. «aplica» recibe el nodo (no lo guarda). */
export function vincula(nodo, aplica) {
  aplica(nodo);
  vivos.add({ ref: new WeakRef(nodo), aplica });
  return nodo;
}

/** Olvida los textos de nodos que ya no están en la página (se llama al cambiar de vista). */
export function limpiaVivos() {
  for (const vivo of vivos) {
    const nodo = vivo.ref.deref();
    if (!nodo || !nodo.isConnected) vivos.delete(vivo);
  }
}

export function ponTitulo(marca) {
  titulo = marca;
  document.title = `${resuelve(marca)} · Regalo`;
}

/** Traduce lo que ya viene escrito en index.html: data-t (texto) y data-t-atributos («alt:clave;aria-label:clave»). */
export function traduceEstatico(raiz = document) {
  for (const el of raiz.querySelectorAll("[data-t]")) vincula(el, (n) => (n.textContent = t(n.dataset.t)));
  for (const el of raiz.querySelectorAll("[data-t-atributos]")) {
    for (const par of el.dataset.tAtributos.split(";")) {
      const [atributo, clave] = par.split(":").map((x) => x.trim());
      if (atributo && clave) vincula(el, (n) => n.setAttribute(atributo, t(clave)));
    }
  }
}

/** Vuelve a escribir todos los textos vivos (al cambiar de idioma, o un dato del que dependen, como el grupo o el tema). */
export function refresca() {
  for (const vivo of vivos) {
    const nodo = vivo.ref.deref();
    if (nodo) vivo.aplica(nodo);
    else vivos.delete(vivo);
  }
  if (titulo) ponTitulo(titulo);
}

export function ponIdioma(lengua, { guarda = false } = {}) {
  if (!IDIOMAS.includes(lengua)) return;
  actual = lengua;
  document.documentElement.lang = lengua;
  if (guarda) {
    try {
      localStorage.setItem(CLAVE, lengua);
    } catch {
      // Sin almacenamiento (modo privado estricto): vale para esta visita.
    }
  }
  refresca();
  for (const boton of document.querySelectorAll("[data-idioma]")) {
    boton.setAttribute("aria-pressed", String(boton.dataset.idioma === lengua));
  }
  window.dispatchEvent(new CustomEvent("idioma", { detail: lengua }));
}

export function iniciaIdioma() {
  let guardado = null;
  try {
    guardado = localStorage.getItem(CLAVE);
  } catch {
    guardado = null;
  }
  const navegador = navigator.languages?.[0] ?? navigator.language;
  traduceEstatico();
  ponIdioma(idiomaInicial({ guardado, navegador }));
  for (const boton of document.querySelectorAll("[data-idioma]")) {
    boton.addEventListener("click", () => ponIdioma(boton.dataset.idioma, { guarda: true }));
  }
}

// ---------- Errores ----------

/** Mensaje de error en el idioma actual a partir del código que manda la API (o los módulos comunes). */
export function textoDeError(err) {
  const codigo = err?.codigo;
  const datos = { ...(err?.datos ?? {}) };
  if (datos.campo) datos.campo = T(`campo.${datos.campo}`);
  if (codigo === "imposible" && datos.nombre) return t("error.imposible_nombre", datos);
  if (codigo && TEXTOS.es[`error.${codigo}`] !== undefined) return t(`error.${codigo}`, datos);
  if (err?.estado >= 500) return t("error.servidor", { estado: err.estado });
  // Mensaje del servidor (en castellano) si no hay traducción; en inglés, uno genérico.
  if (actual === "es" && typeof datos.error === "string") return datos.error;
  return t("error.desconocido");
}

export const TE = (err) => TF(() => textoDeError(err));
