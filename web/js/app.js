// Regalo · la web. Una sola página con rutas en el fragmento (#…), que nunca llega al servidor:
//   #          portada            #crear     crear un sorteo
//   #o=…       organizar          #i=…       invitación (apuntarse)        #p=…   página personal

import { RE_TOKEN } from "./cripto.js";
import { iniciaIdioma, limpiaVivos, ponTitulo, T, TE } from "./idioma.js";
import { h } from "./dom.js";
import { iniciaTema } from "./tema.js";
import { olvida, misSorteos } from "./almacen.js";
import * as inicio from "./vistas/inicio.js";
import * as crear from "./vistas/crear.js";
import * as organizar from "./vistas/organizar.js";
import * as invitacion from "./vistas/invitacion.js";
import * as participante from "./vistas/participante.js";

const main = document.getElementById("contenido");
const VISTAS = { o: organizar, i: invitacion, p: participante };
let turno = 0;

function contexto() {
  const mio = ++turno;
  const ctx = {
    vigente: () => mio === turno,
    /**
     * Pinta la vista. Por defecto lleva el foco al título; con {foco} a otro elemento (tras una acción dentro de la
     * misma vista), y con {sinFoco} no lo mueve.
     */
    pinta(titulo, nodos, { foco, sinFoco = false, arriba = true } = {}) {
      if (!ctx.vigente()) return;
      ponTitulo(titulo);
      main.replaceChildren(...nodos.flat(Infinity).filter(Boolean));
      limpiaVivos();
      if (sinFoco) return;
      const destino = (foco && main.querySelector(foco)) || main.querySelector("h1");
      if (destino) {
        if (!destino.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(destino.tagName)) destino.setAttribute("tabindex", "-1");
        destino.focus({ preventScroll: !arriba });
        if (arriba && !foco) window.scrollTo(0, 0);
        else destino.scrollIntoView({ block: "center" });
      }
    },
    cargando() {
      ctx.pinta(T("comun.cargando"), [h("p", { class: "cargando", "aria-busy": "true" }, T("comun.cargando"))], { sinFoco: true });
    },
    /** Pantalla de error al cargar una vista: enlace no válido, sin conexión o servidor caído. */
    falla(err, token) {
      const guardado = token && misSorteos().some((e) => e.token === token);
      if (err?.estado === 401) {
        ctx.pinta(T("roto.titulo"), [
          h("h1", {}, T("roto.titulo")),
          h("p", { class: "entrada" }, T("roto.caducado")),
          guardado
            ? h("p", {}, h("button", { type: "button", class: "secundario", onclick: () => { olvida(token); location.hash = ""; } }, T("roto.olvidar")))
            : null,
          h("p", {}, h("a", { href: "#" }, T("comun.volver_inicio"))),
        ]);
        return;
      }
      const sinRed = err?.estado === 0;
      ctx.pinta(sinRed ? T("red.titulo") : T("servidor.titulo"), [
        h("h1", {}, sinRed ? T("red.titulo") : T("servidor.titulo")),
        h("p", { class: "entrada" }, TE(err)),
        h("p", { class: "acciones" }, h("button", { type: "button", onclick: enruta }, T("comun.reintentar")), " ", h("a", { href: "#" }, T("comun.volver_inicio"))),
      ]);
    },
  };
  return ctx;
}

function enlaceRoto(ctx) {
  ctx.pinta(T("roto.titulo"), [
    h("h1", {}, T("roto.titulo")),
    h("p", { class: "entrada" }, T("roto.incompleto")),
    h("p", {}, h("a", { href: "#" }, T("comun.volver_inicio"))),
  ]);
}

async function enruta() {
  const ctx = contexto();
  const ruta = location.hash.replace(/^#/, "");
  try {
    if (ruta === "" || ruta === "inicio") return inicio.muestra(ctx);
    if (ruta === "crear") return crear.muestra(ctx);
    const encaje = /^([oip])=(.*)$/.exec(ruta);
    if (encaje && RE_TOKEN.test(encaje[2])) return await VISTAS[encaje[1]].muestra(ctx, encaje[2]);
    return enlaceRoto(ctx);
  } catch (err) {
    // Último recurso: que nunca quede la página en blanco.
    console.error("Error en la vista:", err?.name);
    ctx.falla(err);
  }
}

iniciaIdioma();
iniciaTema();
window.addEventListener("hashchange", enruta);
enruta();
