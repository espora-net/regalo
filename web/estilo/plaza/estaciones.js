import { Seasons } from "./vendor/astronomy-engine-2.1.19/astronomy.mjs";

export const ESTACIONES = ["primavera", "verano", "otono", "invierno"];
const anios = new Map();

export function estacionDe(fecha, latitud) {
  const anio = fecha.getUTCFullYear();
  if (!anios.has(anio)) {
    const s = Seasons(anio);
    anios.set(anio, [s.mar_equinox, s.jun_solstice, s.sep_equinox, s.dec_solstice].map((t) => t.date.getTime()));
  }
  const i = anios.get(anio).findLastIndex((t) => fecha.getTime() >= t);
  return ESTACIONES[((i < 0 ? 3 : i) + (latitud < 0 ? 2 : 0)) % 4];
}
