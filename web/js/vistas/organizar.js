// Página de quien organiza: personas (con «ya lo ha visto» y número de ideas), invitación, añadir a mano, exclusiones,
// sorteo, datos del sorteo y borrado. Quien organiza nunca ve las parejas: solo el estado.

import { api } from "../api.js";
import { olvidaEvento, recuerda } from "../almacen.js";
import { preparaParticipante } from "../cripto.js";
import { T, anuncia, cajaEnlace, campo, campoIdeas, confirma, enlaceDe, fechaCorta, fichaEvento, h, ocupado, t, zonaError } from "../dom.js";
import { TF, textoDeError } from "../idioma.js";
import * as N from "../normaliza.js";
import { camposEvento } from "./crear.js";

export async function muestra(ctx, token) {
  ctx.cargando();
  let datos;
  try {
    datos = await api.organizar(token);
  } catch (err) {
    return ctx.falla(err, token);
  }
  if (!ctx.vigente()) return;
  recuerda({ tipo: "o", token, evento: datos.evento.id, nombre: datos.evento.nombre });

  // Enlace personal recién creado (al añadir a alguien a mano o darle un enlace nuevo): se enseña una sola vez.
  let enlaceNuevo = null;

  const recarga = async (opciones) => {
    try {
      datos = await api.organizar(token);
    } catch (err) {
      return ctx.falla(err, token);
    }
    recuerda({ tipo: "o", token, evento: datos.evento.id, nombre: datos.evento.nombre });
    dibuja(opciones);
  };

  /** Envuelve una acción: errores en un aviso, y después recarga con el foco donde toque. */
  const accion = (boton, hacer, { foco, exito } = {}) =>
    ocupado(boton, async () => {
      try {
        const resultado = await hacer();
        if (resultado === false) return;
        if (resultado?.sorteo_anulado) anuncia(T("org.aviso_anulado"), "aviso");
        else if (exito) anuncia(exito);
        await recarga({ foco });
      } catch (err) {
        anuncia(TF(() => textoDeError(err)), "aviso");
      }
    });

  const nombreDe = (id) => datos.participantes.find((p) => p.id === id)?.nombre ?? "?";
  const sorteado = () => datos.evento.estado === "sorteado";

  // ---------- Cabecera y estado ----------

  function estado() {
    const { evento, participantes } = datos;
    const n = participantes.length;
    if (sorteado()) {
      const vistos = participantes.filter((p) => p.visto).length;
      return h(
        "div",
        { class: "estado-sorteo hecho", id: "estado" },
        h("p", { class: "estado-titulo" }, T("org.estado_hecho", { numero: evento.sorteo, fecha: () => fechaCorta(evento.sorteado_en) })),
        h("p", {}, T("org.estado_vistos", { n: vistos, total: n })),
      );
    }
    if (evento.sorteo > 0) {
      return h("div", { class: "estado-sorteo anulado", id: "estado" }, h("p", { class: "estado-titulo" }, T("org.estado_anulado_titulo")), h("p", {}, T("org.estado_anulado")));
    }
    return h(
      "div",
      { class: "estado-sorteo", id: "estado" },
      h("p", { class: "estado-titulo" }, T("org.estado_abierto", { n })),
      h("p", {}, n < datos.limites.minimo ? T("org.faltan", { n: datos.limites.minimo - n }) : T("org.listo")),
    );
  }

  // ---------- Invitación ----------

  function seccionInvitacion() {
    const abierta = datos.evento.inscripcion_abierta;
    const interruptor = h("input", { type: "checkbox", id: "inscripcion", checked: abierta, role: "switch" });
    interruptor.addEventListener("change", () =>
      accion(interruptor, () => api.editaEvento(token, { inscripcion_abierta: interruptor.checked }), {
        foco: "#inscripcion",
        exito: interruptor.checked ? T("org.inscripcion_abierta_ok") : T("org.inscripcion_cerrada_ok"),
      }),
    );
    const rotar = h("button", { type: "button", class: "secundario" }, T("org.rotar"));
    rotar.addEventListener("click", async () => {
      const si = await confirma({ titulo: T("org.rotar_titulo"), texto: [T("org.rotar_texto")], si: T("org.rotar_si") });
      if (si) accion(rotar, () => api.rotaInvitacion(token), { foco: "#invitacion", exito: T("org.rotar_ok") });
    });
    return h(
      "section",
      { class: "bloque", "aria-labelledby": "invitacion" },
      h("h2", { id: "invitacion", tabindex: "-1" }, T("org.invitacion")),
      h("p", {}, T(`org.invitacion_texto.${datos.evento.grupo ?? "familia"}`)),
      datos.invitacion
        ? cajaEnlace({
            etiqueta: T("org.invitacion_etiqueta"),
            url: enlaceDe("i", datos.invitacion),
            compartir: { titulo: datos.evento.nombre, texto: T("compartir.invitacion", { nombre: datos.evento.nombre }) },
          })
        : null,
      h("div", { class: "casilla interruptor" }, interruptor, h("label", { for: "inscripcion" }, T("org.inscripcion"))),
      h("p", { class: "nota" }, sorteado() ? T("org.inscripcion_sorteado") : abierta ? T("org.inscripcion_si") : T("org.inscripcion_no")),
      h("p", {}, rotar),
    );
  }

  // ---------- Personas ----------

  function persona(p) {
    const etiquetas = [
      h("span", { class: "etiqueta" }, p.registrado ? T("org.se_apunto") : T("org.a_mano")),
      h("span", { class: "etiqueta" }, T("org.n_ideas", { n: p.nIdeas })),
    ];
    if (sorteado()) {
      etiquetas.push(h("span", { class: `etiqueta ${p.visto ? "visto" : "pendiente"}` }, p.visto ? T("org.visto") : T("org.no_visto")));
    }
    const enlace = h("button", { type: "button", class: "secundario pequeno", "aria-label": T("org.enlace_nuevo_aria", { nombre: p.nombre }) }, T("org.enlace_nuevo"));
    enlace.addEventListener("click", async () => {
      const texto = [T("org.enlace_nuevo_texto", { nombre: p.nombre })];
      if (sorteado()) texto.push(T("org.enlace_nuevo_sorteado"));
      if (!(await confirma({ titulo: T("org.enlace_nuevo_titulo", { nombre: p.nombre }), texto, si: T("org.enlace_nuevo_si") }))) return;
      accion(
        enlace,
        async () => {
          const claves = await preparaParticipante();
          const { secreto, ...resto } = claves;
          const r = await api.nuevoEnlace(token, p.id, resto);
          enlaceNuevo = { nombre: p.nombre, url: enlaceDe("p", secreto) };
          return r;
        },
        { foco: "#enlace-nuevo" },
      );
    });
    const quitar = h("button", { type: "button", class: "secundario pequeno peligro-suave", "aria-label": T("org.quitar_aria", { nombre: p.nombre }) }, T("org.quitar"));
    quitar.addEventListener("click", async () => {
      const texto = [T("org.quitar_texto", { nombre: p.nombre })];
      if (sorteado()) texto.push(T("org.quitar_sorteado"));
      if (!(await confirma({ titulo: T("org.quitar_titulo", { nombre: p.nombre }), texto, si: T("org.quitar"), peligro: true }))) return;
      accion(quitar, () => api.quitaParticipante(token, p.id), { foco: "#personas", exito: T("org.quitado", { nombre: p.nombre }) });
    });
    return h("li", { class: "persona" }, h("div", { class: "quien" }, h("strong", {}, p.nombre), h("div", { class: "etiquetas" }, etiquetas)), h("div", { class: "botones" }, enlace, quitar));
  }

  function formularioAnadir() {
    const nombre = campo({ etiqueta: T("org.anadir_nombre"), max: N.LIMITES.nombre, obligatorio: true });
    const ideas = campoIdeas({ etiqueta: T("org.anadir_ideas"), ayuda: T("org.anadir_ideas_ayuda") });
    const error = zonaError();
    const boton = h("button", { type: "submit" }, T("org.anadir_enviar"));
    const formulario = h("form", { class: "formulario", novalidate: true }, nombre.nodo, ideas.nodo, error.nodo, h("p", { class: "acciones" }, boton));
    formulario.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.limpia();
      let cuerpo;
      try {
        cuerpo = { nombre: N.nombrePersona(nombre.control.value) };
      } catch (err) {
        error.muestra(err);
        nombre.control.focus();
        return;
      }
      try {
        cuerpo.ideas = N.ideas(ideas.control.value);
      } catch (err) {
        error.muestra(err);
        ideas.control.focus();
        return;
      }
      await ocupado(boton, async () => {
        try {
          const { secreto, ...claves } = await preparaParticipante();
          const r = await api.anadeParticipante(token, { ...cuerpo, ...claves });
          enlaceNuevo = { nombre: cuerpo.nombre, url: enlaceDe("p", secreto) };
          if (r.sorteo_anulado) anuncia(T("org.aviso_anulado"), "aviso");
          await recarga({ foco: "#enlace-nuevo" });
        } catch (err) {
          error.muestra(err);
        }
      });
    });
    return h(
      "details",
      { class: "plegable" },
      h("summary", {}, T("org.anadir")),
      h("p", { class: "nota" }, T("org.anadir_nota")),
      sorteado() ? h("p", { class: "nota aviso" }, T("org.anadir_sorteado")) : null,
      formulario,
    );
  }

  function cajaEnlaceNuevo() {
    if (!enlaceNuevo) return null;
    const { nombre, url } = enlaceNuevo;
    const listo = h("button", { type: "button", class: "secundario" }, T("org.enlace_listo"));
    listo.addEventListener("click", () => {
      enlaceNuevo = null;
      dibuja({ foco: "#personas" });
    });
    return h(
      "div",
      { class: "tarjeta destacada enlace-nuevo", id: "enlace-nuevo", tabindex: "-1", "aria-labelledby": "enlace-nuevo-titulo" },
      h("h3", { id: "enlace-nuevo-titulo" }, T("org.enlace_de", { nombre })),
      h("p", {}, h("strong", {}, T("org.enlace_una_vez")), " ", T("org.enlace_mandalo", { nombre })),
      cajaEnlace({ etiqueta: T("org.enlace_etiqueta", { nombre }), url, compartir: { titulo: datos.evento.nombre, texto: T("compartir.personal", { nombre, evento: datos.evento.nombre }) } }),
      h("p", { class: "nota" }, T("org.enlace_privacidad")),
      h("p", {}, listo),
    );
  }

  function seccionPersonas() {
    const { participantes, limites } = datos;
    return h(
      "section",
      { class: "bloque", "aria-labelledby": "personas" },
      h("h2", { id: "personas", tabindex: "-1" }, T("org.personas", { n: participantes.length, max: limites.participantes })),
      participantes.length
        ? h("ul", { class: "personas" }, participantes.map(persona))
        : h("p", { class: "nota" }, T("org.sin_personas")),
      cajaEnlaceNuevo(),
      formularioAnadir(),
    );
  }

  // ---------- Exclusiones ----------

  function seccionExclusiones() {
    const { participantes, exclusiones } = datos;
    const guarda = async (boton, lista, exito) => {
      if (sorteado()) {
        const si = await confirma({ titulo: T("org.excl_sorteado_titulo"), texto: [T("org.excl_sorteado")], si: T("org.excl_sorteado_si") });
        if (!si) return;
      }
      accion(boton, () => api.guardaExclusiones(token, lista), { foco: "#exclusiones", exito });
    };
    const lista = exclusiones.length
      ? h(
          "ul",
          { class: "exclusiones" },
          exclusiones.map(([a, b], i) => {
            const quitar = h("button", { type: "button", class: "secundario pequeno", "aria-label": T("org.excl_quitar_aria", { a: nombreDe(a), b: nombreDe(b) }) }, T("org.quitar"));
            quitar.addEventListener("click", () => guarda(quitar, exclusiones.filter((_, j) => j !== i), T("org.excl_quitada")));
            return h("li", {}, h("span", { class: "pareja" }, nombreDe(a), h("span", { class: "flechas", "aria-hidden": "true" }, " ⇄ "), h("span", { class: "sr" }, T("org.excl_y")), nombreDe(b)), quitar);
          }),
        )
      : h("p", { class: "nota" }, T("org.excl_ninguna"));

    let formulario = null;
    if (participantes.length >= 2) {
      const opciones = () => [h("option", { value: "" }, T("org.excl_elige")), ...participantes.map((p) => h("option", { value: p.id }, p.nombre))];
      const a = h("select", { id: "excl-a", required: true }, opciones());
      const b = h("select", { id: "excl-b", required: true }, opciones());
      const error = zonaError();
      const boton = h("button", { type: "submit", class: "secundario" }, T("org.excl_anadir"));
      formulario = h(
        "form",
        { class: "formulario excl-form", novalidate: true },
        h("div", { class: "dos-columnas" }, h("div", { class: "campo" }, h("label", { for: "excl-a" }, T("org.excl_a")), a), h("div", { class: "campo" }, h("label", { for: "excl-b" }, T("org.excl_b")), b)),
        error.nodo,
        h("p", { class: "acciones" }, boton),
      );
      formulario.addEventListener("submit", (e) => {
        e.preventDefault();
        error.limpia();
        if (!a.value || !b.value) {
          error.muestra(T("org.excl_faltan"));
          (a.value ? b : a).focus();
          return;
        }
        if (a.value === b.value) {
          error.muestra(T("org.excl_misma"));
          b.focus();
          return;
        }
        const clave = [a.value, b.value].sort().join("|");
        if (exclusiones.some((par) => [...par].sort().join("|") === clave)) {
          error.muestra(T("org.excl_repetida"));
          return;
        }
        guarda(boton, [...exclusiones, [a.value, b.value]], T("org.excl_anadida"));
      });
    }

    return h(
      "section",
      { class: "bloque", "aria-labelledby": "exclusiones" },
      h("h2", { id: "exclusiones", tabindex: "-1" }, T("org.exclusiones")),
      h("p", {}, T("org.excl_texto")),
      lista,
      datos.posible === false ? h("p", { class: "error" }, T("org.excl_imposible")) : null,
      formulario,
    );
  }

  // ---------- Sorteo ----------

  function seccionSorteo() {
    const n = datos.participantes.length;
    const pocos = n < datos.limites.minimo;
    const rehacer = datos.evento.sorteo > 0;
    const boton = h("button", { type: "button", class: "boton-sorteo", disabled: pocos || datos.posible === false }, rehacer ? T("org.rehacer") : T("org.sortear"));
    boton.addEventListener("click", async () => {
      const texto = rehacer ? [T("org.rehacer_texto"), T("org.sortear_privado")] : [T("org.sortear_texto", { n }), T("org.sortear_privado")];
      const si = await confirma({ titulo: rehacer ? T("org.rehacer_titulo") : T("org.sortear_titulo"), texto, si: rehacer ? T("org.rehacer") : T("org.sortear") });
      if (si) accion(boton, () => api.sortea(token), { foco: "#estado", exito: T("org.sorteado_ok") });
    });
    return h(
      "section",
      { class: "bloque sorteo", "aria-labelledby": "sorteo" },
      h("h2", { id: "sorteo", tabindex: "-1" }, T("org.sorteo")),
      h("p", {}, sorteado() ? T("org.sorteo_hecho_texto") : T("org.sorteo_texto")),
      pocos ? h("p", { class: "nota" }, T("org.faltan", { n: datos.limites.minimo - n })) : null,
      h("p", {}, boton),
    );
  }

  // ---------- Datos y borrado ----------

  function seccionDatos() {
    const campos = camposEvento(datos.evento);
    const error = zonaError();
    const boton = h("button", { type: "submit" }, T("org.datos_guardar"));
    const formulario = h("form", { class: "formulario", novalidate: true }, campos.nodos, error.nodo, h("p", { class: "acciones" }, boton));
    formulario.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.limpia();
      let cuerpo;
      try {
        cuerpo = campos.lee();
      } catch (err) {
        error.muestra(err);
        err.control?.focus();
        return;
      }
      await ocupado(boton, async () => {
        try {
          await api.editaEvento(token, cuerpo);
          anuncia(T("org.datos_ok"));
          await recarga({ foco: "h1" });
        } catch (err) {
          error.muestra(err);
        }
      });
    });
    return h("details", { class: "plegable" }, h("summary", {}, T("org.datos")), formulario);
  }

  function seccionBorrar() {
    const boton = h("button", { type: "button", class: "peligro" }, T("org.borrar"));
    boton.addEventListener("click", async () => {
      const si = await confirma({ titulo: T("org.borrar_titulo", { nombre: datos.evento.nombre }), texto: [T("org.borrar_texto")], si: T("org.borrar"), peligro: true });
      if (!si) return;
      await ocupado(boton, async () => {
        try {
          await api.borraEvento(token);
          olvidaEvento(datos.evento.id);
          anuncia(T("org.borrado", { nombre: datos.evento.nombre }));
          location.hash = "";
        } catch (err) {
          anuncia(TF(() => textoDeError(err)), "aviso");
        }
      });
    });
    return h(
      "section",
      { class: "bloque borrar", "aria-labelledby": "borrar" },
      h("h2", { id: "borrar" }, T("org.borrar_seccion")),
      h("p", {}, T("org.borrar_explica", { fecha: () => fechaCorta(datos.evento.caduca) })),
      h("p", {}, boton),
    );
  }

  function seccionMiEnlace() {
    return h(
      "details",
      { class: "plegable mi-enlace" },
      h("summary", {}, T("org.mi_enlace")),
      cajaEnlace({ etiqueta: T("org.mi_enlace_etiqueta"), url: enlaceDe("o", token), ayuda: T("org.mi_enlace_ayuda") }),
    );
  }

  function dibuja(opciones) {
    ctx.pinta(
      TF(() => `${datos.evento.nombre} · ${t("org.antetitulo")}`),
      [
        h("p", { class: "antetitulo" }, T("org.antetitulo")),
        h("h1", {}, datos.evento.nombre),
        fichaEvento(datos.evento),
        estado(),
        h(
          "div",
          { class: "org" },
          h("div", { class: "org-lateral" }, seccionInvitacion(), seccionMiEnlace()),
          h("div", { class: "org-principal" }, seccionPersonas(), seccionExclusiones(), seccionSorteo(), seccionDatos(), seccionBorrar()),
        ),
      ],
      opciones,
    );
  }

  dibuja();
}
