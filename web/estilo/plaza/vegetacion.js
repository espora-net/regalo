import { ANCHO, ALTO, azarDe, mezcla, rgb } from "./modelo.js";

const ARBOLES = [
  [43, 523, 94, 72, 735], [111, 561, 73, 58, 735], [183, 583, 62, 52, 733],
  [242, 608, 52, 43, 727], [295, 622, 42, 36, 724], [342, 632, 37, 33, 720],
  [387, 638, 33, 30, 718], [424, 645, 29, 26, 716], [457, 652, 25, 25, 710],
  [485, 655, 23, 23, 708], [511, 659, 21, 21, 704], [536, 663, 20, 20, 701],
  [1517, 477, 106, 81, 750], [1433, 550, 80, 63, 742], [1353, 585, 65, 51, 734],
  [1284, 607, 54, 44, 729], [1229, 623, 46, 38, 725], [1179, 635, 39, 34, 722],
  [1136, 645, 34, 30, 718], [1098, 651, 29, 28, 715], [1066, 657, 27, 25, 712],
  [1037, 663, 24, 23, 708], [1011, 666, 22, 22, 705], [988, 668, 20, 20, 702],
];
const PARTERRES = [
  [[0, 739], [534, 709], [526, 755], [0, 789]],
  [[0, 790], [510, 752], [492, 797], [0, 848]],
  [[0, 847], [474, 803], [451, 857], [0, 916]],
  [[886, 712], [1536, 748], [1536, 791], [905, 752]],
  [[900, 759], [1536, 794], [1536, 850], [921, 805]],
  [[916, 809], [1536, 852], [1536, 922], [940, 865]],
];
const silueta = "M0 1 L-.18 .3 L-.65 .55 L-.45 .02 L-1 -.15 L-.6 -.4 L-.72 -.83 L-.2 -.62 L0 -1.2 L.23 -.65 L.72 -.86 L.59 -.4 L1 -.1 L.49 .13 L.66 .58 L.2 .35 Z";

function lienzo(doc, ancho, alto) {
  const c = doc.createElement("canvas");
  c.width = ancho; c.height = alto;
  return c;
}

function pintarHoja(ctx, forma, x, y, tamano, giro, color, venas = true) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(giro); ctx.scale(tamano, tamano);
  ctx.fillStyle = color; ctx.fill(forma);
  ctx.strokeStyle = "rgb(31 61 36 / .48)"; ctx.lineWidth = 0.09; ctx.stroke(forma);
  if (venas) {
    ctx.beginPath(); ctx.moveTo(0, 1.2); ctx.lineTo(0, -0.9); ctx.moveTo(0, 0.45); ctx.lineTo(-0.58, -0.37);
    ctx.moveTo(0, 0.45); ctx.lineTo(0.58, -0.37); ctx.stroke();
  }
  ctx.restore();
}

export function crearVegetacion(doc, estado, tinta) {
  const hoja = new Path2D(silueta);
  const { vegetal, noche } = estado;
  const verdes = [[75, 112, 56], [103, 133, 68], [134, 155, 91], [159, 176, 111], [184, 193, 136]];
  const ocres = [[113, 92, 43], [144, 111, 45], [174, 138, 58], [184, 151, 68], [203, 175, 101]];
  const colores = verdes.map((verde, i) => rgb(mezcla(mezcla(verde, ocres[i], vegetal.otono), [17, 42, 28], noche * 0.75)));
  const arboles = ARBOLES.map(([x, y, rx, ry, suelo], indice) => {
    const borde = 15, ancho = Math.ceil(rx * 2 + borde * 2), alto = Math.ceil(ry * 2 + borde * 2);
    const copa = lienzo(doc, ancho * 2, alto * 2), ctx = copa.getContext("2d");
    ctx.scale(2, 2);
    const azar = azarDe(indice * 1927 + 541);
    const cantidad = Math.round(180 + rx * 11);
    const hojas = Array.from({ length: cantidad }, () => {
      const a = azar() * Math.PI * 2, r = Math.sqrt(azar());
      return {
        x: Math.cos(a) * rx * r, y: Math.sin(a) * ry * r,
        probabilidad: azar(), color: Math.floor(azar() * colores.length),
        tamano: (2 + rx / 33) * (0.6 + azar() * 0.7), giro: azar() * Math.PI * 2,
      };
    }).sort((a, b) => a.y - b.y);
    for (const h of hojas) {
      if (h.probabilidad > vegetal.hojas) continue;
      const lobulo = 0.84 + 0.16 * Math.cos(h.x / rx * 8);
      pintarHoja(ctx, hoja, rx + borde + h.x, ry + borde + h.y * lobulo,
        h.tamano, h.giro, colores[h.color], rx > 34);
    }
    return { x, y, rx, ry, suelo, ancho, alto, copa, indice, borde };
  });

  const jardin = lienzo(doc, ANCHO, ALTO - 695), ctx = jardin.getContext("2d");
  ctx.translate(0, -695);
  const azar = azarDe(714);
  for (const puntos of PARTERRES) {
    const hierba = rgb(mezcla(mezcla([106, 133, 76], [160, 145, 90], vegetal.sequedad), [34, 58, 37], noche * 0.8), 0.3);
    ctx.strokeStyle = hierba; ctx.lineWidth = 0.55;
    for (let i = 0; i < 420; i++) {
      const u = azar(), v = 0.82 + azar() * 0.18;
      const arriba = puntos[0].map((p, j) => p + u * (puntos[1][j] - p));
      const abajo = puntos[3].map((p, j) => p + u * (puntos[2][j] - p));
      const x = arriba[0] + (abajo[0] - arriba[0]) * v, y = arriba[1] + (abajo[1] - arriba[1]) * v;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 1.3, y - 2.3); ctx.stroke();
    }
    for (let i = 0; i < 1300; i++) {
      const u = azar(), v = azar();
      const arriba = puntos[0].map((p, j) => p + u * (puntos[1][j] - p));
      const abajo = puntos[3].map((p, j) => p + u * (puntos[2][j] - p));
      const x = Math.round(arriba[0] + (abajo[0] - arriba[0]) * v);
      const y = Math.round(arriba[1] + (abajo[1] - arriba[1]) * v);
      const p = (y * ANCHO + Math.min(x, ANCHO - 1)) * 4;
      const crece = azar(), flor = azar(), tamano = 0.85 + (y - 700) / 160 + azar() * 0.8;
      if (crece > vegetal.rosales || tinta.data[p] > 173) continue;
      const matiz = mezcla([74, 103, 58], [154, 174, 116], crece * 0.85);
      const color = rgb(mezcla(mezcla(matiz, [135, 140, 85], vegetal.sequedad * 0.3), [18, 43, 29], noche * 0.78));
      ctx.fillStyle = color;
      ctx.strokeStyle = rgb(mezcla([43, 71, 39], [16, 36, 24], noche * 0.8), 0.7); ctx.lineWidth = 0.28;
      ctx.beginPath(); ctx.ellipse(x - tamano, y, tamano * 1.6, tamano * 0.7, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x + tamano, y - tamano, tamano * 1.3, tamano * 0.65, 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - tamano * 2.2, y + tamano * 0.5); ctx.lineTo(x, y - tamano * 0.5);
      ctx.moveTo(x, y - tamano * 1.5); ctx.lineTo(x + tamano * 2, y - tamano * 0.3); ctx.stroke();
      if (flor > vegetal.flores * 0.04) continue;
      const petalo = flor < vegetal.flores * 0.018 ? [205, 141, 115] : [234, 219, 180];
      ctx.fillStyle = rgb(mezcla(petalo, [76, 92, 64], noche * 0.8));
      for (let p = 0; p < 5; p++) {
        const a = p * Math.PI * 2 / 5;
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * tamano, y + Math.sin(a) * tamano,
          tamano * 0.85, tamano * 0.6, a, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(x, y, tamano * 0.44, 0, Math.PI * 2);
      ctx.fillStyle = rgb(mezcla([143, 96, 48], [44, 56, 30], noche)); ctx.fill();
    }
  }
  for (let i = 0; i < 430; i++) {
    const x = azar() * ANCHO, y = 739 + azar() * 183, presencia = azar();
    if (presencia > vegetal.hojarasca || (x > 555 && x < 904)) continue;
    pintarHoja(ctx, hoja, x, y, 1.3 + azar() * 1.7, azar() * Math.PI * 2, colores[i % colores.length], false);
  }
  return { arboles, jardin, hoja, colores };
}

export function pintarVegetacion(ctx, vegetacion, tiempo, estado) {
  ctx.drawImage(vegetacion.jardin, 0, 695);
  for (const arbol of vegetacion.arboles) {
    const { x, y, rx, ry, borde, ancho, alto, copa, indice } = arbol;
    ctx.save(); ctx.translate(x, y + ry);
    ctx.rotate(Math.sin(tiempo * 0.37 + indice * 0.9) * 0.003 + Math.sin(tiempo * 0.19 + x) * 0.002);
    ctx.drawImage(copa, -rx - borde, -2 * ry - borde, ancho, alto);
    ctx.restore();
  }
  if (estado.vegetal.caida < 0.02) return;
  const azar = azarDe(821);
  for (let i = 0; i < 30; i++) {
    const arbol = vegetacion.arboles[Math.floor(azar() * vegetacion.arboles.length)];
    const duracion = 15 + azar() * 13, fase = azar(), activo = azar();
    if (activo > estado.vegetal.caida) continue;
    const t = ((tiempo / duracion + fase) % 1);
    const x = arbol.x + Math.sin(t * 7 + fase * 8) * arbol.rx * 0.36 + t * 15;
    const y = arbol.y + (arbol.suelo - arbol.y + 16) * t;
    const tamano = (1 + arbol.rx / 36) * (0.55 + Math.abs(Math.cos(t * 18)) * 0.45);
    ctx.globalAlpha = Math.min(1, t * 12, (1 - t) * 12);
    pintarHoja(ctx, vegetacion.hoja, x, y, tamano, t * 11 + fase, vegetacion.colores[i % 5], arbol.rx > 45);
  }
  ctx.globalAlpha = 1;
}
