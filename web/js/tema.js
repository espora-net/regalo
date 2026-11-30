// Temas de la web, solo de este dispositivo (no viajan con el sorteo): el de siempre y cuatro festivos. Cambian la
// paleta, un adorno en la marca y una capa decorativa (nieve, estrellas, punto o confeti) que no se puede tocar ni la
// leen los lectores de pantalla. Con «reducir movimiento» la decoración no se mueve.

import { refresca, t, vincula } from "./idioma.js";

export const TEMAS = Object.freeze(["espora", "papanoel", "reyes", "jersey", "fiesta"]);
export const ICONOS_TEMA = Object.freeze({ espora: "🌿", papanoel: "🎅", reyes: "👑", jersey: "🧶", fiesta: "🎉" });
const CLAVE = "regalo:tema";
// Color de la barra del navegador en móvil (el --papel de cada tema).
const BARRA = { espora: "#f9faf2", papanoel: "#fdf4ee", reyes: "#141a3d", jersey: "#7c1b25", fiesta: "#fff8ee" };
const PIEZAS = 28;

let actual = "espora";

export const temaActual = () => actual;

export function ponTema(tema, { guarda = false } = {}) {
  if (!TEMAS.includes(tema)) return;
  actual = tema;
  document.documentElement.setAttribute("data-tema", tema);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BARRA[tema]);
  if (guarda) {
    try {
      localStorage.setItem(CLAVE, tema);
    } catch {
      // Sin almacenamiento: vale para esta visita.
    }
  }
  for (const opcion of document.querySelectorAll("[data-tema-opcion]")) {
    opcion.setAttribute("aria-pressed", String(opcion.dataset.temaOpcion === tema));
  }
  for (const icono of document.querySelectorAll(".tema-boton .tema-icono")) icono.textContent = ICONOS_TEMA[tema];
  refresca();
  window.dispatchEvent(new CustomEvent("tema", { detail: tema }));
}

function decoracion() {
  const capa = document.createElement("div");
  capa.className = "decoracion";
  capa.setAttribute("aria-hidden", "true");
  for (let i = 0; i < PIEZAS; i++) capa.append(document.createElement("i"));
  document.body.prepend(capa);
}

function selector() {
  const boton = document.getElementById("tema-boton");
  const menu = document.getElementById("tema-menu");
  if (!boton || !menu) return;
  const opciones = [...menu.querySelectorAll("[data-tema-opcion]")];
  vincula(boton, (n) => n.setAttribute("aria-label", t("tema.boton_aria", { nombre: t(`tema.${actual}`) })));

  const abre = () => {
    menu.hidden = false;
    boton.setAttribute("aria-expanded", "true");
    (opciones.find((o) => o.getAttribute("aria-pressed") === "true") ?? opciones[0]).focus();
  };
  const cierra = ({ foco = true } = {}) => {
    if (menu.hidden) return;
    menu.hidden = true;
    boton.setAttribute("aria-expanded", "false");
    if (foco) boton.focus();
  };
  boton.addEventListener("click", () => (menu.hidden ? abre() : cierra()));
  for (const opcion of opciones) {
    opcion.addEventListener("click", () => {
      ponTema(opcion.dataset.temaOpcion, { guarda: true });
      cierra();
    });
  }
  menu.addEventListener("keydown", (e) => {
    const i = opciones.indexOf(document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      cierra();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const paso = e.key === "ArrowDown" ? 1 : -1;
      opciones[(i + paso + opciones.length) % opciones.length].focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      opciones[e.key === "Home" ? 0 : opciones.length - 1].focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !boton.contains(e.target)) cierra({ foco: false });
  });
  menu.addEventListener("focusout", (e) => {
    if (e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== boton) cierra({ foco: false });
  });
}

export function iniciaTema() {
  const inicial = document.documentElement.getAttribute("data-tema");
  decoracion();
  selector();
  ponTema(TEMAS.includes(inicial) ? inicial : "espora");
}
