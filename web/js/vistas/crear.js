// Crear un sorteo: hace falta la clave de creación. Después se muestran el enlace de organización (que hay que guardar)
// y el de invitación (para mandar a la familia).

import { api } from "../api.js";
import { claveCreador, recuerda } from "../almacen.js";
import { T, cajaEnlace, campo, enlaceDe, h, ocupado, zonaError } from "../dom.js";
import { TF, refresca, t } from "../idioma.js";
import * as N from "../normaliza.js";

const ICONOS_GRUPO = { familia: "🏡", amigos: "🍻", trabajo: "💼" };

/** Elegir familia, amigos o trabajo: tres tarjetas (botones de opción nativos). Cambia algunos textos del formulario. */
function campoGrupo(inicial, alCambiar) {
  const opciones = N.GRUPOS.map((g) => {
    const control = h("input", { type: "radio", name: "grupo", value: g, id: `grupo-${g}`, checked: g === inicial });
    control.addEventListener("change", () => control.checked && alCambiar(g));
    return h(
      "label",
      { class: "opcion-grupo", for: `grupo-${g}`, "data-grupo": g },
      control,
      h("span", { class: "icono", "aria-hidden": "true" }, ICONOS_GRUPO[g]),
      h("span", { class: "nombre" }, T(`grupo.${g}`)),
      h("span", { class: "detalle" }, T(`grupo.${g}.detalle`)),
    );
  });
  return h(
    "fieldset",
    { class: "grupos", "aria-describedby": "grupo-ayuda" },
    h("legend", {}, T("crear.grupo")),
    h("div", { class: "opciones-grupo" }, opciones),
    h("p", { class: "ayuda", id: "grupo-ayuda" }, T("crear.grupo_ayuda")),
  );
}

/** Campos comunes a crear y editar un sorteo. */
export function camposEvento(evento = {}) {
  let grupoActual = N.GRUPOS.includes(evento.grupo) ? evento.grupo : "familia";
  const grupo = campoGrupo(grupoActual, (g) => {
    grupoActual = g;
    refresca();
  });
  const segunGrupo = (prefijo) => TF(() => t(`${prefijo}.${grupoActual}`));
  const nombre = campo({ etiqueta: T("crear.nombre"), max: N.LIMITES.evento, obligatorio: true, valor: evento.nombre, placeholder: segunGrupo("crear.nombre_ejemplo") });
  const fecha = campo({ etiqueta: T("crear.fecha"), tipo: "date", valor: evento.fecha, ayuda: T("crear.fecha_ayuda"), opcional: true });
  const presupuesto = campo({ etiqueta: T("crear.presupuesto"), max: N.LIMITES.presupuesto, valor: evento.presupuesto, placeholder: T("crear.presupuesto_ejemplo"), opcional: true });
  const mensaje = campo({ etiqueta: segunGrupo("crear.mensaje"), multilinea: true, maxTotal: N.LIMITES.mensaje, valor: evento.mensaje, filas: 3, ayuda: T("crear.mensaje_ayuda"), opcional: true });
  return {
    nodos: [grupo, nombre.nodo, h("div", { class: "dos-columnas" }, fecha.nodo, presupuesto.nodo), mensaje.nodo],
    /** Lee y valida (con las mismas reglas que el servidor). Lanza ErrorDatos con el control que falla. */
    lee() {
      const pares = [
        [nombre.control, () => N.nombreEvento(nombre.control.value)],
        [fecha.control, () => N.fecha(fecha.control.value)],
        [presupuesto.control, () => N.presupuesto(presupuesto.control.value)],
        [mensaje.control, () => N.mensaje(mensaje.control.value)],
      ];
      const valores = [];
      for (const [control, valida] of pares) {
        try {
          valores.push(valida());
        } catch (err) {
          err.control = control;
          throw err;
        }
      }
      const [n, f, p, m] = valores;
      return { nombre: n, fecha: f, presupuesto: p, mensaje: m, grupo: N.grupo(grupoActual) };
    },
  };
}

function hecho(ctx, { id, organizador, invitacion }, nombre, grupo) {
  recuerda({ tipo: "o", token: organizador, evento: id, nombre });
  ctx.pinta(T("crear.hecho_titulo"), [
    h("p", { class: "antetitulo" }, nombre),
    h("h1", {}, T("crear.hecho_titulo")),
    h("p", { class: "entrada" }, T(`crear.hecho_entrada.${grupo}`)),
    h(
      "section",
      { class: "tarjeta destacada guardalo", "aria-labelledby": "enlace-org" },
      h("h2", { id: "enlace-org" }, T("crear.org_titulo")),
      h("p", {}, h("strong", {}, T("crear.org_guardalo")), " ", T("crear.org_texto")),
      cajaEnlace({ etiqueta: T("crear.org_etiqueta"), url: enlaceDe("o", organizador), ayuda: T("crear.org_ayuda") }),
    ),
    h(
      "section",
      { class: "tarjeta", "aria-labelledby": "enlace-inv" },
      h("h2", { id: "enlace-inv" }, T("crear.inv_titulo")),
      h("p", {}, T(`crear.inv_texto.${grupo}`)),
      cajaEnlace({
        etiqueta: T("crear.inv_etiqueta"),
        url: enlaceDe("i", invitacion),
        compartir: { titulo: nombre, texto: T("compartir.invitacion", { nombre }) },
      }),
    ),
    h("p", { class: "acciones" }, h("a", { class: "boton", href: `#o=${organizador}` }, T("crear.ir_organizar"))),
  ]);
}

export function muestra(ctx) {
  const recordada = claveCreador.lee();
  const clave = campo({ etiqueta: T("crear.clave"), tipo: "password", obligatorio: true, valor: recordada, autocomplete: "current-password", ayuda: T("crear.clave_ayuda") });
  const recordar = h("input", { type: "checkbox", id: "recordar-clave", checked: Boolean(recordada) });
  const evento = camposEvento();
  const error = zonaError();
  const boton = h("button", { type: "submit" }, T("crear.enviar"));
  const formulario = h(
    "form",
    { class: "formulario", novalidate: true },
    h("fieldset", {}, h("legend", {}, T("crear.datos")), evento.nodos),
    h(
      "fieldset",
      { class: "clave" },
      h("legend", {}, T("crear.permiso")),
      clave.nodo,
      h("div", { class: "casilla" }, recordar, h("label", { for: "recordar-clave" }, T("crear.recordar"))),
    ),
    error.nodo,
    h("p", { class: "acciones" }, boton, h("a", { href: "#", class: "boton secundario" }, T("comun.cancelar"))),
  );

  formulario.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.limpia();
    let datos;
    try {
      datos = evento.lee();
    } catch (err) {
      error.muestra(err);
      err.control?.focus();
      return;
    }
    const valorClave = clave.control.value;
    if (!valorClave) {
      error.muestra(T("crear.falta_clave"));
      clave.control.focus();
      return;
    }
    await ocupado(boton, async () => {
      try {
        const respuesta = await api.creaEvento(valorClave, datos);
        if (recordar.checked) claveCreador.guarda(valorClave);
        else claveCreador.borra();
        hecho(ctx, respuesta, datos.nombre, datos.grupo);
      } catch (err) {
        error.muestra(err);
        if (err?.codigo === "clave_creador") clave.control.focus();
      }
    });
  });

  ctx.pinta(T("crear.titulo"), [
    h("p", { class: "antetitulo" }, T("crear.antetitulo")),
    h("h1", {}, T("crear.titulo")),
    h("p", { class: "entrada" }, T("crear.entrada")),
    formulario,
  ]);
}
