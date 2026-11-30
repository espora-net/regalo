// Portada: qué es, cómo va en tres pasos, la privacidad explicada sin tecnicismos y los sorteos guardados aquí.

import { misSorteos, olvida } from "../almacen.js";
import { T, confirma, espora, h, sobre } from "../dom.js";
import { TF, t } from "../idioma.js";
import { temaActual } from "../tema.js";

function sorteoGuardado(entrada, repinta) {
  const rol = entrada.tipo === "o" ? T("inicio.mis.organizas") : T("inicio.mis.participas", { nombre: entrada.persona ?? "" });
  const olvidar = h("button", { type: "button", class: "secundario pequeno", "aria-label": T("inicio.mis.olvidar_aria", { nombre: entrada.nombre ?? "" }) }, T("inicio.mis.olvidar"));
  olvidar.addEventListener("click", async () => {
    const si = await confirma({
      titulo: T("inicio.mis.olvidar_titulo"),
      texto: [entrada.tipo === "o" ? T("inicio.mis.olvidar_texto_o") : T("inicio.mis.olvidar_texto_p")],
      si: T("inicio.mis.olvidar"),
      peligro: true,
    });
    if (!si) return;
    olvida(entrada.token);
    repinta();
  });
  return h(
    "li",
    { class: `mi-sorteo ${entrada.tipo === "o" ? "organizo" : "participo"}` },
    h("a", { href: `#${entrada.tipo}=${entrada.token}` }, entrada.nombre || T("inicio.mis.sin_nombre")),
    h("span", { class: "rol" }, rol),
    olvidar,
  );
}

function seccionMisSorteos(repinta) {
  const lista = misSorteos();
  return h(
    "section",
    { class: "mis-sorteos", "aria-labelledby": "mis-sorteos" },
    h("h2", { id: "mis-sorteos", tabindex: "-1" }, T("inicio.mis.titulo")),
    lista.length
      ? [h("ul", { class: "lista-mis" }, lista.map((e) => sorteoGuardado(e, repinta))), h("p", { class: "nota" }, T("inicio.mis.nota"))]
      : h("p", { class: "nota" }, T("inicio.mis.vacio")),
  );
}

export function muestra(ctx, opciones = {}) {
  const repinta = () => muestra(ctx, { foco: "#mis-sorteos" });
  const hay = misSorteos().length > 0;
  const mis = seccionMisSorteos(repinta);
  ctx.pinta(
    T("inicio.titulo_pagina"),
    [
      h(
        "section",
        { class: "portada aparece" },
        h(
          "div",
          { class: "portada-texto" },
          h("p", { class: "antetitulo" }, T("inicio.antetitulo")),
          h("h1", {}, T("inicio.titulo")),
          h("p", { class: "entrada" }, T("inicio.entrada")),
          h("p", { class: "acciones" }, h("a", { class: "boton", href: "#crear" }, T("inicio.crear")), h("span", { class: "nota" }, T("inicio.crear_nota"))),
        ),
        h(
          "div",
          { class: "portada-sobre" },
          sobre(T("inicio.sobre_para")),
          // Pegatina del tema festivo (el de siempre no tiene).
          h("span", { class: "grito", "aria-hidden": "true" }, TF(() => (temaActual() === "espora" ? "" : t(`tema.grito.${temaActual()}`)))),
        ),
      ),
      hay ? mis : null,
      h(
        "section",
        { class: "como", "aria-labelledby": "como-va" },
        h("h2", { id: "como-va" }, T("inicio.como")),
        h(
          "ol",
          { class: "pasos" },
          [1, 2, 3].map((n) => h("li", {}, h("h3", {}, T(`inicio.paso${n}.titulo`)), h("p", {}, T(`inicio.paso${n}.texto`)))),
        ),
      ),
      h(
        "section",
        { class: "tarjeta privacidad", "aria-labelledby": "privacidad" },
        h("div", { class: "sello-pequeno", "aria-hidden": "true" }, espora("espora-sello")),
        h("div", {}, h("h2", { id: "privacidad" }, T("inicio.privacidad.titulo")), h("p", {}, T("inicio.privacidad.texto")), h("p", { class: "nota" }, T("inicio.privacidad.detalle"))),
      ),
      hay ? null : mis,
    ],
    opciones,
  );
}
