import { calcularCielo } from "./astronomia.js";
import { estacionDe } from "./estaciones.js";

export const ANCHO = 1536;
export const ALTO = 922;
export const LUGAR = Object.freeze({ latitud: 40.482594, longitud: -3.364294, elevacionMetros: 588.1 });
export const ZONA_HORARIA = "Europe/Madrid";

// Plataformas laterales y cubiertas: nunca la punta de una aguja.
export const NIDOS = Object.freeze([
  { id: "oidor", x: 383, y: 431, apoyo: 445, escala: 0.78, lado: 1 },
  { id: "santa-maria", x: 923, y: 278, apoyo: 293, escala: 0.87, lado: 1 },
  { id: "ayuntamiento", x: 1465, y: 358, apoyo: 376, escala: 0.93, lado: 1 },
]);

export const limita = (valor, minimo = 0, maximo = 1) => Math.max(minimo, Math.min(maximo, valor));
export const suave = (a, b, valor) => {
  const t = limita((valor - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mezcla = (a, b, t) => a.map((valor, i) => valor + (b[i] - valor) * limita(t));
export const rgb = (color, alfa) => `rgb(${color.map((c) => Math.round(limita(c, 0, 255))).join(" ")}${alfa === undefined ? "" : ` / ${limita(alfa)}`})`;

export function azarDe(semilla) {
  let n = semilla;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Panoramica meridional: este a la izquierda, sur al centro, oeste a la derecha. */
export function proyectar(azimut, altura) {
  if (!Number.isFinite(azimut) || !Number.isFinite(altura)) throw new TypeError("Angulos no finitos");
  const relativo = ((azimut - 180 + 540) % 360 + 360) % 360 - 180;
  if (Math.abs(relativo) > 90 || altura < -0.3 || altura > 90) return null;
  return { x: ANCHO / 2 + relativo * ANCHO / 180, y: 620 - altura * 580 / 90 };
}

const calendario = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONA_HORARIA, year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", hourCycle: "h23",
});
const partesDe = (fecha) => Object.fromEntries(calendario.formatToParts(fecha).map((p) => [p.type, p.value]));

export function minutosDe(fecha) {
  const partes = partesDe(fecha);
  return Number(partes.hour) * 60 + Number(partes.minute);
}

export function fechaEnHora(fecha, minutos) {
  if (!Number.isInteger(minutos) || minutos < 0 || minutos > 1439) throw new RangeError("Hora fuera del dia");
  const partes = partesDe(fecha);
  const objetivo = Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day), 0, minutos);
  const civil = (instante) => {
    const p = partesDe(new Date(instante));
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  };
  const desfases = new Set([-43_200_000, 43_200_000].map((d) => civil(objetivo + d) - objetivo - d));
  const candidatos = [...desfases].map((d) => objetivo - d).sort((a, b) => a - b);
  // En el cambio de hora: primera ocurrencia si se repite; avanzar el hueco si no existe.
  const instante = candidatos.find((t) => civil(t) === objetivo) ?? candidatos.find((t) => civil(t) > objetivo);
  if (instante === undefined) throw new RangeError("No se pudo convertir la hora de Alcala");
  return new Date(instante);
}

export function vegetacionDe(fecha) {
  const partes = partesDe(fecha);
  const anio = Number(partes.year);
  const dia = (Date.UTC(anio, Number(partes.month) - 1, Number(partes.day)) - Date.UTC(anio, 0, 0)) / 86_400_000
    + (Number(partes.hour) + Number(partes.minute) / 60) / 24;
  const hojas = suave(76, 124, dia) * (1 - suave(292, 328, dia));
  const otono = suave(266, 309, dia);
  const rosales = suave(91, 139, dia) * (1 - suave(312, 347, dia));
  const flores = limita(
    (0.96 * Math.exp(-(((dia - 155) / 31) ** 2)) + 0.63 * Math.exp(-(((dia - 270) / 24) ** 2)))
    * suave(111, 128, dia) * (1 - suave(296, 316, dia)),
  );
  return {
    estacion: estacionDe(fecha, LUGAR.latitud), dia, hojas, otono, rosales, flores,
    caida: suave(289, 307, dia) * (1 - suave(319, 335, dia)),
    hojarasca: suave(293, 325, dia) * (1 - suave(337, 353, dia)),
    sequedad: suave(163, 222, dia) * (1 - suave(246, 279, dia)),
  };
}

export function estadoDe(fecha, catalogo) {
  const cielo = calcularCielo(fecha, LUGAR, catalogo);
  const { sol, luna } = cielo;
  const noche = 1 - suave(-12, 3, sol.altura);
  return {
    ...cielo, fecha, vegetal: vegetacionDe(fecha), noche,
    actividad: sol.altura > -1,
    solEnPlano: proyectar(sol.azimut, sol.alturaAparente),
    lunaEnPlano: proyectar(luna.azimut, luna.alturaAparente),
    momento: sol.altura < -12 ? "noche" : sol.altura < -3 ? "crepusculo"
      : sol.altura < 9 ? (sol.azimut < 180 ? "amanecer" : "atardecer") : "dia",
  };
}

export function brilloEstrella(estrella, estado) {
  if (estrella.altura <= 0) return 0;
  const oscuridad = 1 - suave(-12, -3, estado.sol.altura);
  const luna = estado.luna.fraccionIluminada * suave(0, 40, estado.luna.altura);
  const limite = -1 + 5.6 * oscuridad - 0.8 * luna;
  const masa = 1 / (Math.sin(estrella.altura * Math.PI / 180) + 0.50572 * (estrella.altura + 6.07995) ** -1.6364);
  const magnitud = estrella.magnitud + 0.2 * (masa - 1);
  return oscuridad * suave(limite + 0.2, limite - 0.8, magnitud) * limita(10 ** (-0.18 * (magnitud + 0.5)), 0.08, 1);
}

export function interpolarAstro(antes, despues, t) {
  const giro = ((despues.azimut - antes.azimut + 540) % 360) - 180;
  return {
    azimut: antes.azimut + giro * limita(t),
    altura: antes.altura + (despues.altura - antes.altura) * limita(t),
  };
}
