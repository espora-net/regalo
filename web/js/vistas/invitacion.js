// Invitación: datos del sorteo, quién se ha apuntado ya y el formulario para apuntarse. Las claves se crean aquí, en el
// navegador; al servidor solo le llegan la clave pública, la privada cifrada y un token de acceso derivado.

import { api } from "../api.js";
import { misSorteos, recuerda } from "../almacen.js";
import { preparaParticipante } from "../cripto.js";
import { T, cajaEnlace, campo, campoIdeas, enlaceDe, fichaEvento, h, ocupado, zonaError } from "../dom.js";
import * as N from "../normaliza.js";

function apuntado(ctx, evento, nombre, secreto) {
  ctx.pinta(T("inv.hecho_titulo", { nombre }), [
    h("p", { class: "antetitulo" }, evento.nombre),
    h("h1", {}, T("inv.hecho_titulo", { nombre })),
    h("p", { class: "entrada" }, T("inv.hecho_entrada")),
    h(
      "section",
      { class: "tarjeta destacada guardalo", "aria-labelledby": "tu-enlace" },
      h("h2", { id: "tu-enlace" }, T("inv.tu_enlace")),
      h("p", {}, h("strong", {}, T("inv.guardalo")), " ", T("inv.guardalo_texto")),
      cajaEnlace({ etiqueta: T("inv.tu_enlace_etiqueta"), url: enlaceDe("p", secreto), ayuda: T("inv.tu_enlace_ayuda") }),
    ),
    h("p", { class: "acciones" }, h("a", { class: "boton", href: `#p=${secreto}` }, T("inv.ir_a_mi_pagina"))),
  ]);
}

export async function muestra(ctx, token) {
  ctx.cargando();
  let datos;
  try {
    datos = await api.invitacion(token);
  } catch (err) {
    return ctx.falla(err, token);
  }
  if (!ctx.vigente()) return;
  const { evento, participantes, plazas } = datos;
  const yaAqui = misSorteos().filter((e) => e.tipo === "p" && e.evento === evento.id);

  const cabecera = [h("p", { class: "antetitulo" }, T("inv.antetitulo")), h("h1", {}, evento.nombre), fichaEvento(evento)];

  const quienes = h(
    "section",
    { class: "bloque", "aria-labelledby": "apuntados" },
    h("h2", { id: "apuntados" }, T("inv.apuntados", { n: participantes.length })),
    participantes.length ? h("ul", { class: "nombres" }, participantes.map((n) => h("li", {}, n))) : h("p", { class: "nota" }, T("inv.nadie")),
  );

  const recordatorio = yaAqui.length
    ? h(
        "div",
        { class: "tarjeta aviso-suave" },
        h("p", {}, T("inv.ya_aqui")),
        h("ul", {}, yaAqui.map((e) => h("li", {}, h("a", { href: `#p=${e.token}` }, T("inv.ir_como", { nombre: e.persona ?? "" }))))),
      )
    : null;

  let cuerpo;
  if (evento.estado !== "abierto") {
    cuerpo = h("div", { class: "tarjeta cerrado" }, h("h2", {}, T("inv.sorteado_titulo")), h("p", {}, T("inv.sorteado")));
  } else if (!evento.inscripcion_abierta) {
    cuerpo = h("div", { class: "tarjeta cerrado" }, h("h2", {}, T("inv.cerrada_titulo")), h("p", {}, T("inv.cerrada")));
  } else if (plazas <= 0) {
    cuerpo = h("div", { class: "tarjeta cerrado" }, h("h2", {}, T("inv.lleno_titulo")), h("p", {}, T("inv.lleno", { max: participantes.length })));
  } else {
    const nombre = campo({ etiqueta: T("inv.nombre"), max: N.LIMITES.nombre, obligatorio: true, autocomplete: "given-name", ayuda: T("inv.nombre_ayuda") });
    const ideas = campoIdeas();
    const error = zonaError();
    const boton = h("button", { type: "submit" }, T("inv.enviar"));
    cuerpo = h(
      "section",
      { class: "bloque apuntarse", "aria-labelledby": "apuntarse" },
      h("h2", { id: "apuntarse" }, T("inv.apuntarse")),
      h("p", {}, T(`inv.apuntarse_texto.${evento.grupo ?? "familia"}`)),
      h("form", { class: "formulario", novalidate: true, id: "formulario-apuntarse" }, nombre.nodo, ideas.nodo, error.nodo, h("p", { class: "acciones" }, boton)),
    );
    cuerpo.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      error.limpia();
      let datosPersona;
      try {
        datosPersona = { nombre: N.nombrePersona(nombre.control.value) };
      } catch (err) {
        error.muestra(err);
        nombre.control.focus();
        return;
      }
      try {
        datosPersona.ideas = N.ideas(ideas.control.value);
      } catch (err) {
        error.muestra(err);
        ideas.control.focus();
        return;
      }
      const repetido = participantes.some((n) => N.claveNombre(n) === N.claveNombre(datosPersona.nombre));
      if (repetido) {
        error.muestra({ codigo: "repetido", datos: { nombre: datosPersona.nombre } });
        nombre.control.focus();
        return;
      }
      await ocupado(boton, async () => {
        try {
          const { secreto, ...claves } = await preparaParticipante();
          await api.apuntarse(token, { ...datosPersona, ...claves });
          recuerda({ tipo: "p", token: secreto, evento: evento.id, nombre: evento.nombre, persona: datosPersona.nombre });
          apuntado(ctx, evento, datosPersona.nombre, secreto);
        } catch (err) {
          error.muestra(err);
        }
      });
    });
  }

  ctx.pinta(T("inv.titulo_pagina", { nombre: evento.nombre }), [
    cabecera,
    h("div", { class: "dos-bloques" }, h("div", {}, recordatorio, cuerpo), h("div", {}, quienes, h("p", { class: "nota privacidad-nota" }, T("inv.privacidad")))),
  ]);
}
