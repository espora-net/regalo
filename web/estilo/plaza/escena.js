import { ANCHO, ALTO, NIDOS, estadoDe, brilloEstrella, proyectar, interpolarAstro, mezcla, rgb, suave, limita, minutosDe, fechaEnHora } from "./modelo.js";
import { crearCiguenas, avanzarCiguenas, pintarCiguena, pintarNido } from "./ciguenas.js";
import { crearVegetacion, pintarVegetacion } from "./vegetacion.js";
import { pintarDiscoLunar } from "./luna.js";

const PASO = 1 / 60;
const INTERVALO_CIELO = 30_000;
const recurso = (ruta) => new URL(ruta, import.meta.url);
const FAROLAS = [
  [618, 447, 4.1], [574, 481, 3.1], [657, 483, 3.1],
  [562, 589, 1.8], [580, 605, 1.5], [513, 631, 1.6], [543, 650, 1.4],
  [993, 592, 2.1], [973, 609, 1.8], [961, 614, 1.5], [1025, 648, 1.4],
];

async function imagen(ruta) {
  const img = new Image();
  img.src = recurso(ruta).href;
  await img.decode();
  return img;
}

function capa(doc, ancho = ANCHO, alto = ALTO) {
  const c = doc.createElement("canvas");
  c.width = ancho; c.height = alto;
  return c;
}

export async function crearEscena(canvas, notificar, fallar) {
  const [arquitectura, mapa, respuesta] = await Promise.all([
    imagen("../pie/plaza-cervantes-capa.webp"),
    imagen("./vendor/luna-lro/albedo.webp"),
    fetch(recurso("./catalogo-estrellas.json"), { signal: AbortSignal.timeout(15_000) }),
  ]);
  if (!respuesta.ok) throw new Error(`Catalogo de estrellas: HTTP ${respuesta.status}`);
  const catalogo = await respuesta.json(), doc = canvas.ownerDocument;
  const contexto = canvas.getContext("2d", { alpha: false });
  if (!contexto) throw new Error("Canvas 2D no disponible");
  const fondo = capa(doc), terreno = capa(doc), textura = capa(doc, mapa.naturalWidth, mapa.naturalHeight);
  const luna = capa(doc, 96, 96), lunar = luna.getContext("2d");
  const fondoCtx = fondo.getContext("2d"), terrenoCtx = terreno.getContext("2d", { willReadFrequently: true });
  const texturaCtx = textura.getContext("2d", { willReadFrequently: true });
  texturaCtx.drawImage(mapa, 0, 0);
  const albedo = texturaCtx.getImageData(0, 0, textura.width, textura.height);
  terrenoCtx.drawImage(arquitectura, 0, 0, ANCHO, ALTO);
  const tinta = terrenoCtx.getImageData(0, 0, ANCHO, ALTO);
  let estado, siguiente, bandada, vegetacion, estrellas, claveVegetal;
  let activo = false, destruida = false, raf = 0, anterior = 0, ultimoDibujo = 0, acumulado = 0;
  let instante = Date.now(), fotogramas = 0, ultimoEstadoAves = "";
  let horaElegida = null, cambioHora = false, rafHora = 0;

  function actualizarCielo() {
    estado = estadoDe(new Date(instante), catalogo);
    siguiente = estadoDe(new Date(instante + INTERVALO_CIELO), catalogo);
    if (!bandada || cambioHora) bandada = crearCiguenas(estado.actividad);
    const { noche } = estado;
    const crepusculo = suave(-16, -4, estado.sol.altura) * (1 - suave(-3, 15, estado.sol.altura));
    const cima = mezcla([241, 246, 230], [8, 28, 23], noche);
    const horizonte = mezcla(mezcla([234, 240, 221], [232, 194, 145], crepusculo * 0.65), [38, 65, 47], noche * 0.84);
    const gradiente = fondoCtx.createLinearGradient(0, 0, 0, 640);
    gradiente.addColorStop(0, rgb(cima)); gradiente.addColorStop(0.64, rgb(mezcla(cima, horizonte, 0.55)));
    gradiente.addColorStop(1, rgb(horizonte));
    fondoCtx.fillStyle = gradiente; fondoCtx.fillRect(0, 0, ANCHO, ALTO);
    const sol = estado.solEnPlano;
    if (sol) {
      const halo = fondoCtx.createRadialGradient(sol.x, sol.y, 7, sol.x, sol.y, 110);
      halo.addColorStop(0, "rgb(249 226 165 / .26)"); halo.addColorStop(1, "rgb(249 226 165 / 0)");
      fondoCtx.fillStyle = halo; fondoCtx.fillRect(sol.x - 110, sol.y - 110, 220, 220);
    }
    estrellas = estado.estrellas.map((e, i) => ({ ...e, siguiente: siguiente.estrellas[i], brillo: brilloEstrella(e, estado) }))
      .filter((e) => e.brillo > 0.003 && (proyectar(e.azimut, e.altura) || proyectar(e.siguiente.azimut, e.siguiente.altura)));
    lunar.putImageData(new ImageData(pintarDiscoLunar(albedo, estado.luna, noche, 96), 96, 96), 0, 0);
    const luzLuna = estado.luna.fraccionIluminada * suave(0, 55, estado.luna.altura);
    const clave = `${Math.round(estado.vegetal.dia * 4)}:${Math.round(noche * 32)}:${Math.round(luzLuna * 24)}`;
    if (clave !== claveVegetal) {
      terrenoCtx.clearRect(0, 0, ANCHO, ALTO);
      terrenoCtx.drawImage(arquitectura, 0, 0, ANCHO, ALTO);
      terrenoCtx.globalCompositeOperation = "source-atop";
      terrenoCtx.fillStyle = rgb([13, 35, 26], noche * (0.78 - 0.1 * luzLuna));
      terrenoCtx.fillRect(0, 0, ANCHO, ALTO);
      terrenoCtx.globalCompositeOperation = "source-over";
      const luz = suave(0.35, 0.85, noche);
      if (luz > 0) {
        for (const [x, y, tamano] of FAROLAS) {
          const halo = terrenoCtx.createRadialGradient(x, y, 0, x, y, tamano * 6);
          halo.addColorStop(0, rgb([236, 204, 133], 0.2 * luz));
          halo.addColorStop(1, rgb([236, 204, 133], 0));
          terrenoCtx.fillStyle = halo; terrenoCtx.fillRect(x - tamano * 6, y - tamano * 6, tamano * 12, tamano * 12);
          terrenoCtx.beginPath(); terrenoCtx.ellipse(x, y, tamano * 0.55, tamano * 1.3, 0, 0, Math.PI * 2);
          terrenoCtx.fillStyle = rgb([234, 218, 159], luz * 0.8); terrenoCtx.fill();
        }
      }
      vegetacion = crearVegetacion(doc, estado, tinta);
      claveVegetal = clave;
    }
    canvas.dataset.momento = estado.momento;
    canvas.dataset.estacion = estado.vegetal.estacion;
    notificar({ ...estado, minutos: minutosDe(estado.fecha), simulada: horaElegida !== null });
    cambioHora = false;
  }

  function actualizarReloj() {
    instante = horaElegida ?? Date.now();
    if (cambioHora || instante - estado.fecha.getTime() >= INTERVALO_CIELO || instante < estado.fecha.getTime()) actualizarCielo();
  }

  function posicion(antes, despues, t) {
    const p = interpolarAstro(
      { ...antes, altura: antes.alturaAparente ?? antes.altura },
      { ...despues, altura: despues.alturaAparente ?? despues.altura }, t,
    );
    return proyectar(p.azimut, p.altura);
  }

  function dibujar() {
    if (destruida || !canvas.width || !canvas.height) return;
    const ctx = contexto, t = limita((instante - estado.fecha.getTime()) / INTERVALO_CIELO);
    ctx.setTransform(canvas.width / ANCHO, 0, 0, canvas.height / ALTO, 0, 0);
    ctx.drawImage(fondo, 0, 0);
    for (const estrella of estrellas) {
      const p = posicion(estrella, estrella.siguiente, t);
      if (!p) continue;
      const centelleo = 0.87 + 0.13 * Math.sin(bandada.tiempo * (1.1 + estrella.magnitud * 0.1) + estrella.azimut * 5);
      const radio = limita(1.3 - estrella.magnitud * 0.17, 0.42, 1.7);
      ctx.fillStyle = rgb(estrella.indiceColor > 0.8 ? [244, 221, 171] : [230, 240, 218], estrella.brillo * centelleo);
      ctx.beginPath(); ctx.arc(p.x, p.y, radio, 0, Math.PI * 2); ctx.fill();
      if (estrella.magnitud < 0.6) {
        ctx.fillStyle = "rgb(229 236 207 / .07)";
        ctx.beginPath(); ctx.arc(p.x, p.y, radio * 3.1, 0, Math.PI * 2); ctx.fill();
      }
    }
    const sol = posicion(estado.sol, siguiente.sol, t);
    if (sol) {
      const disco = ctx.createRadialGradient(sol.x, sol.y, 0, sol.x, sol.y, 13);
      disco.addColorStop(0, "#fffbd3"); disco.addColorStop(0.76, "#f8e4a3"); disco.addColorStop(1, "#e6c37c");
      ctx.beginPath(); ctx.arc(sol.x, sol.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = disco; ctx.fill(); ctx.strokeStyle = "rgb(119 115 62 / .3)"; ctx.lineWidth = 0.5; ctx.stroke();
    }
    const posicionLuna = posicion(estado.luna, siguiente.luna, t);
    if (posicionLuna) {
      ctx.globalAlpha = 0.3 + estado.noche * 0.7;
      ctx.drawImage(luna, posicionLuna.x - 15, posicionLuna.y - 15, 30, 30);
      ctx.globalAlpha = 1;
    }
    for (const ave of [...bandada.aves].sort((a, b) => b.z - a.z)) {
      if (ave.estado === "vuelo") pintarCiguena(ctx, ave, bandada.tiempo, estado.noche);
    }
    ctx.drawImage(terreno, 0, 0);
    pintarVegetacion(ctx, vegetacion, bandada.tiempo, estado);
    for (const nido of NIDOS) pintarNido(ctx, nido, estado.noche);
    for (const ave of bandada.aves) {
      if (ave.estado !== "vuelo") pintarCiguena(ctx, ave, bandada.tiempo, estado.noche);
    }
    for (const nido of NIDOS) pintarNido(ctx, nido, estado.noche, true);
    const estados = bandada.aves.map((a) => a.estado).join(",");
    if (estados !== ultimoEstadoAves) {
      canvas.dataset.aves = estados; ultimoEstadoAves = estados;
    }
    canvas.dataset.fotograma = String(++fotogramas);
  }

  function errorDeDibujo(error) {
    suspender(); cancelAnimationFrame(rafHora); destruida = true; observador.disconnect(); fallar(error);
  }

  function fotograma(ahora) {
    if (!activo || destruida) return;
    raf = requestAnimationFrame(fotograma);
    const intervalo = 1000 / 30, desdeDibujo = ahora - ultimoDibujo;
    if (desdeDibujo < intervalo) return;
    try {
      actualizarReloj();
      const dt = anterior ? Math.min((ahora - anterior) / 1000, 0.1) : 0;
      anterior = ahora; ultimoDibujo = ahora - (desdeDibujo % intervalo); acumulado += dt;
      while (acumulado >= PASO) {
        avanzarCiguenas(bandada, PASO, estado.actividad); acumulado -= PASO;
      }
      dibujar();
    } catch (error) {
      errorDeDibujo(error);
    }
  }

  function redimensionar() {
    const ancho = canvas.getBoundingClientRect().width;
    if (!ancho) return;
    const dpr = Math.min(devicePixelRatio || 1, 2, 2400 / ancho);
    canvas.width = Math.round(ancho * dpr);
    canvas.height = Math.round(canvas.width * ALTO / ANCHO);
    dibujar();
  }

  function suspender() {
    activo = false; cancelAnimationFrame(raf); raf = 0; anterior = 0; acumulado = 0;
  }

  actualizarCielo();
  redimensionar();
  const observador = new ResizeObserver(() => {
    try { redimensionar(); } catch (error) { errorDeDibujo(error); }
  });
  observador.observe(canvas);
  canvas.addEventListener("contextlost", () => errorDeDibujo(new Error("Se perdio el contexto grafico")), { once: true });
  return {
    fijarHora(minutos) {
      if (destruida) return;
      horaElegida = minutos === null ? null : fechaEnHora(new Date(), minutos).getTime();
      cambioHora = true;
      if (!rafHora) rafHora = requestAnimationFrame(() => {
        rafHora = 0;
        if (!cambioHora || destruida) return;
        try { actualizarReloj(); dibujar(); } catch (error) { errorDeDibujo(error); }
      });
    },
    activar(continuar) {
      if (destruida) return;
      if (!continuar) { suspender(); return; }
      if (activo) return;
      try {
        instante = horaElegida ?? Date.now(); actualizarCielo(); activo = true;
        raf = requestAnimationFrame(fotograma);
      } catch (error) { errorDeDibujo(error); }
    },
    destruir() { suspender(); cancelAnimationFrame(rafHora); observador.disconnect(); destruida = true; },
  };
}
