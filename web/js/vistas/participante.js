// Página personal: el sobre del sorteo (se abre aquí, en el navegador, con la clave que solo está en el enlace) y las
// ideas propias. El servidor manda las ideas de todo el mundo para no saber a quién mira cada cual.

import { api } from "../api.js";
import { recuerda } from "../almacen.js";
import { abreAsignacion, abrePrivada, derivaAcceso } from "../cripto.js";
import { T, anuncia, cajaEnlace, campoIdeas, enlaceDe, espora, fichaEvento, h, listaIdeas, ocupado, ponTexto, sobre as dibujoSobre, zonaError } from "../dom.js";
import * as N from "../normaliza.js";

const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const espera = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

export async function muestra(ctx, secreto) {
  ctx.cargando();
  let acceso;
  let datos;
  try {
    acceso = await derivaAcceso(secreto);
    datos = await api.yo(acceso);
  } catch (err) {
    return ctx.falla(err, secreto);
  }
  if (!ctx.vigente()) return;
  const { evento, yo, participantes } = datos;
  recuerda({ tipo: "p", token: secreto, evento: evento.id, nombre: evento.nombre, persona: yo.nombre });

  // ---------- El sobre ----------

  async function receptorActual(zona, error) {
    let actuales;
    try {
      actuales = await api.yo(acceso);
    } catch (err) {
      if (ctx.vigente() && zona.isConnected) {
        if (err.estado === 401) zona.replaceChildren(error.nodo);
        error.muestra(err.estado === 401 ? T("roto.caducado") : err);
      }
      return null;
    }
    if (!ctx.vigente() || !zona.isConnected) return null;
    if (actuales.evento.estado !== "sorteado" || actuales.evento.sorteo !== evento.sorteo || actuales.yo.sobre?.ct !== yo.sobre.ct) {
      zona.replaceChildren(error.nodo);
      error.muestra(T("part.sorteo_cambiado"));
      return null;
    }
    try {
      const privada = await abrePrivada(secreto, actuales.yo.clave_privada_cifrada, actuales.yo.clave_iv);
      const asignacion = await abreAsignacion(privada, actuales.evento.id, actuales.yo.id, actuales.yo.sobre);
      const receptor = actuales.participantes.find((p) => p.id === asignacion.receptor);
      if (!receptor || asignacion.sorteo !== actuales.evento.sorteo) throw new Error("asignación no vigente");
      return ctx.vigente() && zona.isConnected ? receptor : null;
    } catch {
      if (ctx.vigente() && zona.isConnected) error.muestra(T("part.no_abre"));
      return null;
    }
  }

  function carta(receptor, zona, error) {
    const ideas = h("div", {}, listaIdeas(receptor.ideas, T("part.sin_ideas", { nombre: receptor.nombre })));
    const actualizar = h("button", { type: "button", class: "secundario" }, T("part.actualizar_ideas"));
    actualizar.addEventListener("click", () =>
      ocupado(actualizar, async () => {
        error.limpia();
        const actual = await receptorActual(zona, error);
        if (!actual) return;
        ideas.replaceChildren(listaIdeas(actual.ideas, T("part.sin_ideas", { nombre: actual.nombre })));
        anuncia(T("part.ideas_actualizadas"));
      }),
    );
    const cerrar = h("button", { type: "button", class: "secundario" }, T("part.cerrar"));
    cerrar.addEventListener("click", () => {
      zona.replaceWith(zonaSobre());
      document.getElementById("abrir")?.focus();
    });
    return h(
      "div",
      { class: "carta aparece", id: "carta" },
      h("div", { class: "sello-pequeno carta-sello", "aria-hidden": "true" }, espora("espora-sello")),
      h("p", { class: "te-ha-tocado" }, T("part.te_ha_tocado")),
      h("h2", { class: "receptor", id: "receptor", tabindex: "-1" }, receptor.nombre),
      h("h3", {}, T("part.sus_ideas", { nombre: receptor.nombre })),
      ideas,
      h("p", { class: "nota" }, T("part.ideas_pueden_cambiar")),
      evento.presupuesto ? h("p", { class: "nota" }, T("part.presupuesto", { presupuesto: evento.presupuesto })) : null,
      h("p", { class: "nota secreto" }, T("part.secreto")),
      error.nodo,
      h("p", { class: "acciones centradas" }, actualizar, cerrar),
    );
  }

  function seccionSobre() {
    if (!yo.sobre) {
      return h(
        "section",
        { class: "tarjeta espera", "aria-labelledby": "sobre-titulo" },
        dibujoSobre(T("part.para", { nombre: yo.nombre }), { lacre: false, clase: "pequeno-sobre" }),
        h("h2", { id: "sobre-titulo" }, T("part.espera_titulo")),
        h("p", {}, T("part.espera")),
        h("p", { class: "nota" }, T("part.participan", { n: participantes.length }), " ", participantes.map((p) => p.nombre).join(" · ")),
      );
    }
    return h(
      "section",
      { class: "bloque sobre-seccion", "aria-labelledby": "sobre-titulo" },
      h("h2", { id: "sobre-titulo" }, T("part.sobre_titulo")),
      h("p", { class: "nota" }, yo.visto ? T("part.ya_visto") : T("part.sobre_texto", { numero: evento.sorteo })),
      zonaSobre(),
    );
  }

  function zonaSobre() {
    const zona = h("div", { class: "zona-sobre" });
    const error = zonaError();
    const sobre = dibujoSobre(T("part.para", { nombre: yo.nombre }));
    const abrir = h("button", { type: "button", class: "abrir lacrado", id: "abrir" }, yo.visto ? T("part.abrir_otra_vez") : T("part.abrir"));
    zona.append(sobre, h("p", { class: "acciones centradas" }, abrir), error.nodo);

    abrir.addEventListener("click", () =>
      ocupado(abrir, async () => {
        error.limpia();
        const receptor = await receptorActual(zona, error);
        if (!receptor) return;
        if (!sinMovimiento()) {
          sobre.classList.add("abriendo");
          await espera(1500);
        }
        if (!ctx.vigente() || !zona.isConnected) return;
        zona.replaceChildren(carta(receptor, zona, error));
        document.getElementById("receptor")?.focus();
        if (!yo.visto) {
          try {
            await api.visto(acceso);
            yo.visto = true;
          } catch {
            // No pasa nada si falla: solo es el aviso para quien organiza.
          }
        }
      }),
    );

    return zona;
  }

  // ---------- Mis ideas ----------

  function seccionIdeas() {
    const ideas = campoIdeas({ valor: yo.ideas, etiqueta: T("part.mis_ideas_etiqueta") });
    const error = zonaError();
    const boton = h("button", { type: "submit" }, T("part.guardar_ideas"));
    const formulario = h("form", { class: "formulario", novalidate: true }, ideas.nodo, error.nodo, h("p", { class: "acciones" }, boton));
    formulario.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.limpia();
      let lista;
      try {
        lista = N.ideas(ideas.control.value);
      } catch (err) {
        error.muestra(err);
        ideas.control.focus();
        return;
      }
      await ocupado(boton, async () => {
        try {
          const r = await api.guardaIdeas(acceso, lista);
          yo.ideas = r.ideas;
          ideas.control.value = r.ideas.join("\n");
          ideas.control.dispatchEvent(new Event("input"));
          anuncia(T("part.ideas_guardadas"));
        } catch (err) {
          error.muestra(err);
        }
      });
    });
    return h(
      "section",
      { class: "bloque", "aria-labelledby": "mis-ideas" },
      h("h2", { id: "mis-ideas" }, T("part.mis_ideas")),
      h("p", {}, T("part.mis_ideas_texto")),
      formulario,
    );
  }

  function seccionEnlace() {
    return h(
      "details",
      { class: "plegable mi-enlace" },
      h("summary", {}, T("part.mi_enlace")),
      cajaEnlace({ etiqueta: T("part.mi_enlace_etiqueta"), url: enlaceDe("p", secreto), ayuda: T("part.mi_enlace_ayuda") }),
    );
  }

  const saludo = h("p", { class: "entrada" });
  ponTexto(saludo, T("part.hola", { nombre: yo.nombre }));

  ctx.pinta(T("part.titulo_pagina", { nombre: evento.nombre }), [
    h("p", { class: "antetitulo" }, T("part.antetitulo")),
    h("h1", {}, evento.nombre),
    saludo,
    fichaEvento(evento),
    h("div", { class: "dos-bloques participante" }, h("div", {}, seccionSobre()), h("div", {}, seccionIdeas(), seccionEnlace())),
  ]);
}
