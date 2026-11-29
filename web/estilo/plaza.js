const TEXTOS = {
  es: {
    cargar: "El paisaje de Alcalá de Henares",
    pausar: "Pausar paisaje", reanudar: "Animar paisaje", detalle: "Sobre el paisaje",
    error: "La animación no está disponible; se conserva el grabado.",
    estatico: "Grabado estático",
    pausa: "en pausa",
    momentos: { dia: "día", noche: "noche", crepusculo: "crepúsculo", amanecer: "amanecer", atardecer: "atardecer" },
    estaciones: { primavera: "primavera", verano: "verano", otono: "otoño", invierno: "invierno" },
    explicacion: "Vista ilustrada hacia el sur: este a la izquierda y oeste a la derecha. Sol, Luna y estrellas calculados para la plaza de Cervantes; las estaciones siguen el calendario de Alcalá, estés donde estés. Los astros fuera de esta mitad del cielo o detrás de los edificios quedan ocultos; sus discos se amplían para poder verlos. Las cigüeñas regresan a sus nidos y descansan al anochecer. Los plátanos de paseo y los rosales cambian gradualmente con las estaciones. No es una cámara ni información meteorológica en directo.",
  },
  en: {
    cargar: "The Alcalá de Henares landscape",
    pausar: "Pause landscape", reanudar: "Animate landscape", detalle: "About the landscape",
    error: "The animation is unavailable; the engraving is still displayed.",
    estatico: "Static engraving",
    pausa: "paused",
    momentos: { dia: "day", noche: "night", crepusculo: "twilight", amanecer: "dawn", atardecer: "sunset" },
    estaciones: { primavera: "spring", verano: "summer", otono: "autumn", invierno: "winter" },
    explicacion: "An illustrated view facing south: east on the left, west on the right. The Sun, Moon and stars are calculated for Plaza de Cervantes; the seasons follow the calendar in Alcalá, wherever you are. Objects outside this half of the sky or behind buildings are hidden; the discs are enlarged so you can see them. Storks return to their nests and rest at night. London plane trees and roses change gradually with the seasons. This is not a webcam or live weather information.",
  },
};

function iniciar(picture) {
  const doc = picture.ownerDocument, pie = picture.closest(".pie");
  const plaza = doc.createElement("div"); plaza.className = "plaza";
  picture.replaceWith(plaza); plaza.append(picture);
  const canvas = doc.createElement("canvas"); canvas.setAttribute("aria-hidden", "true"); plaza.append(canvas);
  const barra = doc.createElement("div"); barra.className = "plaza-barra";
  const estadoTexto = doc.createElement("p"); estadoTexto.className = "plaza-estado";
  estadoTexto.setAttribute("role", "status");
  const opciones = doc.createElement("div"); opciones.className = "plaza-opciones";
  const pausa = doc.createElement("button"); pausa.type = "button"; pausa.className = "plaza-pausa"; pausa.disabled = true;
  const detalle = doc.createElement("details"); detalle.className = "plaza-detalle";
  const resumen = doc.createElement("summary"), explicacion = doc.createElement("p");
  detalle.append(resumen, explicacion); opciones.append(pausa, detalle); barra.append(estadoTexto, opciones);
  plaza.before(barra);
  const movimiento = matchMedia("(prefers-reduced-motion: reduce)");
  let manual = null, visible = false, escena, estado, cargando = false, error = false;
  const pausada = () => manual ?? movimiento.matches;
  const palabras = () => TEXTOS[doc.documentElement.lang.startsWith("es") ? "es" : "en"];

  function traducir() {
    const t = palabras();
    pausa.textContent = error ? t.estatico : pausada() ? t.reanudar : t.pausar;
    resumen.textContent = t.detalle; explicacion.textContent = t.explicacion;
    const descripcion = error ? t.error : estado
      ? `Alcalá de Henares · ${t.momentos[estado.momento]} · ${t.estaciones[estado.vegetal.estacion]}${pausada() ? ` · ${t.pausa}` : ""}`
      : t.cargar;
    if (estadoTexto.textContent !== descripcion) estadoTexto.textContent = descripcion;
    plaza.dataset.pausa = String(pausada());
  }

  function fallo(causa) {
    error = true; delete plaza.dataset.lista; barra.dataset.error = "";
    plaza.dataset.activa = "false";
    pausa.disabled = true; escena?.destruir(); traducir();
    console.error("[espora/plaza] No se pudo mostrar el paisaje animado.", causa);
  }

  function sincronizar() {
    escena?.activar(visible && !doc.hidden && !pausada());
    plaza.dataset.activa = String(Boolean(escena && visible && !doc.hidden && !pausada() && !error));
    traducir();
  }

  async function cargar() {
    if (cargando || error) return;
    cargando = true;
    try {
      const { crearEscena } = await import("./plaza/escena.js");
      escena = await crearEscena(canvas, (actual) => { estado = actual; traducir(); }, fallo);
      plaza.dataset.lista = ""; pausa.disabled = false; sincronizar();
    } catch (causa) { fallo(causa); }
  }

  const precarga = new IntersectionObserver((entradas) => {
    if (entradas.some((entrada) => entrada.isIntersecting)) { precarga.disconnect(); cargar(); }
  }, { rootMargin: "250px" });
  const visibilidad = new IntersectionObserver((entradas) => {
    visible = entradas.some((entrada) => entrada.isIntersecting); sincronizar();
  });
  precarga.observe(plaza); visibilidad.observe(plaza);
  pausa.addEventListener("click", () => { manual = !pausada(); sincronizar(); });
  movimiento.addEventListener("change", sincronizar);
  doc.addEventListener("visibilitychange", sincronizar);
  const idioma = new MutationObserver(traducir);
  idioma.observe(doc.documentElement, { attributes: true, attributeFilter: ["lang"] });
  window.addEventListener("pagehide", () => escena?.activar(false));
  window.addEventListener("pageshow", sincronizar);
  detalle.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape") { detalle.open = false; resumen.focus(); }
  });
  pie.addEventListener("focusout", (evento) => {
    if (!detalle.contains(evento.relatedTarget)) detalle.open = false;
  });
  traducir();
}

for (const picture of document.querySelectorAll(".pie > .pie-grabado")) iniciar(picture);
