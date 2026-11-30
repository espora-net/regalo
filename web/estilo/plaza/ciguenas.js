import { NIDOS, limita, suave, azarDe, mezcla, rgb } from "./modelo.js";

const TAU = Math.PI * 2;
const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const hogar = (ave) => ({
  x: ave.nido.x + (ave.id % 2 ? 6 : -6) * ave.nido.escala,
  y: ave.nido.y - 12 * ave.escala, z: 0,
});

export function crearCiguenas(actividad) {
  const azar = azarDe(9257);
  return {
    tiempo: 0, azar, descanso: 120 + azar() * 120, siguienteAve: 0,
    aves: NIDOS.flatMap((nido, n) => [0, 1].map((pareja) => {
      const id = n * 2 + pareja;
      const ave = {
        id, nido, escala: nido.escala * (pareja ? 0.9 : 1),
        estado: actividad ? "posada" : "dormida", transcurrido: 0,
        espera: 0, suenio: actividad ? 0 : 1,
        vx: 0, vy: 0, vz: 0, rumbo: nido.x > 768 ? Math.PI : 0,
        alabeo: 0, fase: id * 1.73, progreso: 0, trayecto: null,
      };
      Object.assign(ave, hogar(ave));
      return ave;
    })),
  };
}

function comenzarTrayecto(ave, estado, destino, duracion) {
  const salida = estado === "despegue";
  const lado = ave.nido.x < 768 ? 1 : -1;
  ave.trayecto = [
    { x: ave.x, y: ave.y, z: ave.z },
    { x: ave.x + (salida ? lado * 35 : ave.vx * 2), y: ave.y - (salida ? 68 : 28), z: ave.z + 28 },
    { x: destino.x - lado * 24, y: destino.y - (salida ? 15 : 65), z: destino.z + 30 },
    destino,
  ];
  ave.estado = estado;
  ave.transcurrido = 0;
  ave.duracion = duracion;
  ave.progreso = 0;
}

function enCurva(puntos, t) {
  const u = 1 - t;
  return Object.fromEntries(["x", "y", "z"].map((eje) => [eje,
    u ** 3 * puntos[0][eje] + 3 * u ** 2 * t * puntos[1][eje]
    + 3 * u * t ** 2 * puntos[2][eje] + t ** 3 * puntos[3][eje],
  ]));
}

/** Paso acotado de la simulacion; los cambios de luz no sustituyen la posicion del ave. */
export function avanzarCiguenas(bandada, dt, actividad) {
  if (!Number.isFinite(dt) || dt < 0 || dt > 0.1) throw new RangeError("El paso debe estar entre 0 y 0.1 segundos");
  bandada.tiempo += dt;
  const anteriores = bandada.aves.map((a) => ({ x: a.x, y: a.y, z: a.z }));
  let enAire = bandada.aves.some((a) => ["vuelo", "despegue", "regreso"].includes(a.estado));
  if (!actividad) bandada.descanso = Math.max(120, bandada.descanso);
  else if (!enAire) bandada.descanso -= dt;
  for (const ave of bandada.aves) {
    const previo = { x: ave.x, y: ave.y, z: ave.z };
    ave.transcurrido += dt;
    const descansando = !actividad && (ave.estado === "dormida" || ave.estado === "posada");
    ave.suenio += ((descansando ? 1 : 0) - ave.suenio) * (1 - Math.exp(-dt * 0.6));
    if (!actividad && !["dormida", "regreso"].includes(ave.estado)) {
      if (ave.estado === "posada") {
        ave.estado = "dormida";
      } else {
        comenzarTrayecto(ave, "regreso", hogar(ave), Math.max(7, distancia(ave, hogar(ave)) / 42));
      }
    } else if (actividad && ave.estado === "dormida") {
      ave.estado = "posada";
      ave.transcurrido = 0;
    }

    if (actividad && !enAire && bandada.descanso <= 0 && ave.estado === "posada" && ave.id === bandada.siguienteAve) {
      comenzarTrayecto(ave, "despegue", {
        x: limita(ave.x + (ave.x < 768 ? 160 : -190), 175, 1355),
        y: 185 + ave.id * 13, z: 20 + ave.id * 12,
      }, 7.5);
      enAire = true;
      bandada.siguienteAve = (ave.id + 1) % bandada.aves.length;
    }

    if (ave.estado === "vuelo") {
      const fase = bandada.tiempo * 0.06 + ave.id * 1.45;
      const destino = { x: 768 + 550 * Math.cos(fase), y: 185 + 67 * Math.sin(fase * 1.7), z: 35 + 105 * Math.sin(fase) };
      let ax = (destino.x - ave.x) * 0.13 - ave.vx * 0.65;
      let ay = (destino.y - ave.y) * 0.3 - ave.vy * 0.8;
      let az = (destino.z - ave.z) * 0.24 - ave.vz * 0.8;
      for (let i = 0; i < anteriores.length; i++) {
        if (i === ave.id) continue;
        const otra = anteriores[i], d = distancia(ave, otra);
        if (d > 0 && d < 65) {
          const fuerza = (65 - d) / d * 0.9;
          ax += (ave.x - otra.x) * fuerza;
          ay += (ave.y - otra.y) * fuerza;
          az += (ave.z - otra.z) * fuerza;
        }
      }
      ave.vx += ax * dt; ave.vy += ay * dt; ave.vz += az * dt;
      const velocidad = Math.hypot(ave.vx, ave.vy, ave.vz);
      if (velocidad > 55) {
        ave.vx *= 55 / velocidad; ave.vy *= 55 / velocidad; ave.vz *= 55 / velocidad;
      }
      ave.x += ave.vx * dt; ave.y += ave.vy * dt; ave.z += ave.vz * dt;
      if (ave.transcurrido > ave.espera) {
        comenzarTrayecto(ave, "regreso", hogar(ave), Math.max(8, distancia(ave, hogar(ave)) / 42));
      }
    } else if (ave.estado === "despegue" || ave.estado === "regreso") {
      ave.progreso = limita(ave.transcurrido / ave.duracion);
      Object.assign(ave, enCurva(ave.trayecto, suave(0, 1, ave.progreso)));
      if (dt > 0) {
        ave.vx = (ave.x - previo.x) / dt;
        ave.vy = (ave.y - previo.y) / dt;
        ave.vz = (ave.z - previo.z) / dt;
      }
      if (ave.progreso === 1) {
        const aterriza = ave.estado === "regreso";
        ave.estado = aterriza ? (actividad ? "posada" : "dormida") : "vuelo";
        ave.transcurrido = 0;
        ave.espera = aterriza ? 0 : 18 + bandada.azar() * 16;
        if (aterriza) {
          ave.vx = 0; ave.vy = 0; ave.vz = 0;
          bandada.descanso = 120 + bandada.azar() * 120;
        }
      }
    }
    if (Math.hypot(ave.vx, ave.vz) > 1) {
      const deseado = Math.atan2(ave.vz, ave.vx);
      const giro = Math.atan2(Math.sin(deseado - ave.rumbo), Math.cos(deseado - ave.rumbo));
      ave.rumbo += limita(giro, -dt * 1.8, dt * 1.8);
      ave.alabeo += (limita(giro * 0.7, -0.48, 0.48) - ave.alabeo) * (1 - Math.exp(-dt * 3));
    }
  }
}

export function poseCiguena(ave, tiempo) {
  const posada = ave.estado === "posada" || ave.estado === "dormida";
  const duerme = suave(0.2, 0.85, ave.suenio), despierta = posada ? 1 - duerme : 0;
  const ciclo = (tiempo + ave.id * 7.9) % (42 + ave.id * 2.7);
  const acicalar = despierta * suave(10, 12, ciclo) * (1 - suave(17, 20, ciclo));
  const estirar = despierta * suave(28, 30, ciclo) * (1 - suave(33, 36, ciclo));
  const plegado = posada ? 1 : ave.estado === "despegue" ? 1 - suave(0, 0.25, ave.progreso)
    : ave.estado === "regreso" ? suave(0.88, 1, ave.progreso) : 0;
  const aterrizando = ave.estado === "regreso" ? suave(0.55, 0.9, ave.progreso) : 0;
  const batido = ave.estado === "despegue" || (ave.estado === "regreso" && ave.progreso > 0.5)
    ? 1 : suave(0.64, 0.93, Math.sin(tiempo * 0.43 + ave.fase));
  const aleteo = Math.sin(tiempo * TAU * 2.25 + ave.fase);
  return {
    posada, plegado, aterrizando, duerme, acicalar, estirar,
    mirar: Math.sin(tiempo * 0.31 + ave.fase) * 1.5 * despierta,
    balanceo: Math.sin(tiempo * 0.23 + ave.fase) * 0.45 * despierta,
    ala: 0.1 + 0.055 * Math.sin(tiempo * 0.8 + ave.fase) + aleteo * 0.82 * batido,
    muneca: Math.sin(tiempo * TAU * 2.25 + ave.fase - 0.38) * 0.22 * batido,
    patas: Math.max(plegado, aterrizando),
    escala: posada ? ave.escala : (0.91 * 420 / (420 + ave.z)) * (1 - plegado) + ave.escala * plegado,
  };
}

function forma(ctx, puntos, relleno, borde, grosor = 0.55) {
  ctx.beginPath();
  puntos.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = relleno; ctx.fill();
  if (borde) { ctx.strokeStyle = borde; ctx.lineWidth = grosor; ctx.stroke(); }
}

function linea(ctx, puntos, color, grosor) {
  ctx.beginPath();
  puntos.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.strokeStyle = color; ctx.lineWidth = grosor; ctx.stroke();
}

export function pintarNido(ctx, nido, noche, frente = false) {
  const azar = azarDe(Math.round(nido.x));
  const oscuro = rgb(mezcla([49, 70, 40], [16, 32, 22], noche * 0.75));
  const claro = rgb(mezcla([156, 151, 107], [61, 75, 47], noche * 0.8));
  ctx.save(); ctx.translate(nido.x, nido.y); ctx.scale(nido.escala, nido.escala);
  ctx.lineCap = "round";
  if (!frente) {
    const alto = (nido.apoyo - nido.y) / nido.escala;
    linea(ctx, [{ x: -13, y: 4 }, { x: -9, y: alto }, { x: 10, y: alto }, { x: 13, y: 4 }], oscuro, 1);
    linea(ctx, [{ x: -15, y: 4 }, { x: 15, y: 4 }], oscuro, 1.5);
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 4.8, 0, 0, TAU);
    ctx.fillStyle = oscuro; ctx.fill();
  }
  for (let i = 0; i < 52; i++) {
    const x = (azar() - 0.5) * 29, y = (frente ? 1 : -3) + azar() * 4;
    const longitud = 5 + azar() * 13, inclinacion = (azar() - 0.5) * 6;
    linea(ctx, [{ x: x - longitud / 2, y }, { x: x + longitud / 2, y: y + inclinacion }],
      i % 3 ? oscuro : claro, 0.55 + azar() * 0.6);
  }
  ctx.restore();
}

export function pintarCiguena(ctx, ave, tiempo, noche) {
  const pose = poseCiguena(ave, tiempo);
  const blanco = rgb(mezcla([249, 248, 226], [154, 176, 157], noche * 0.72));
  const sombra = rgb(mezcla([195, 209, 179], [81, 108, 90], noche * 0.78));
  const negro = rgb(mezcla([27, 49, 36], [10, 25, 21], noche));
  const rojo = rgb(mezcla([155, 72, 44], [84, 57, 37], noche * 0.8));
  ctx.save(); ctx.translate(ave.x, ave.y); ctx.scale(pose.escala, pose.escala);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (pose.posada) {
    ctx.scale(Math.cos(ave.rumbo) < 0 ? -1 : 1, 1);
    const { duerme, acicalar, estirar, mirar, balanceo } = pose;
    const respirar = Math.sin(tiempo * 1.3 + ave.fase) * 0.12;
    for (const x of duerme > 0.5 ? [-2] : [-2, 1.5]) {
      linea(ctx, [{ x: x + balanceo, y: 2 - estirar * 0.9 }, { x: x - 0.7 + balanceo * 0.3, y: 7 },
        { x, y: 12 }, { x: x + 2.5, y: 12.3 }], rojo, 0.75);
    }
    ctx.translate(balanceo, -estirar * 0.9);
    ctx.beginPath(); ctx.ellipse(-0.5, respirar + duerme * 2, 6, 4.4, -0.28, 0, TAU);
    ctx.fillStyle = blanco; ctx.fill(); ctx.strokeStyle = negro; ctx.lineWidth = 0.55; ctx.stroke();
    forma(ctx, [{ x: -6.5 - estirar * 3, y: -1 - estirar }, { x: 2, y: 1 }, { x: 0, y: 4 + estirar },
      { x: -8 - estirar * 4, y: 5 + estirar * 2 }, { x: -6 - estirar * 3, y: 1 }], negro);
    for (let i = 0; i < 5; i++) {
      linea(ctx, [{ x: -4 + i * 1.2, y: -1 }, { x: -6 + i * 1.1 - estirar * 3, y: 3.8 + estirar }], sombra, 0.35);
    }
    const cabeza = {
      x: 4.5 * (1 - duerme) - 3 * duerme + mirar - acicalar * 7,
      y: (-11 - estirar * 3.2) * (1 - duerme) - 0.5 * duerme + acicalar * 9.3
        + Math.sin(tiempo * 0.21 + ave.fase) * 0.4 * (1 - duerme),
    };
    ctx.beginPath(); ctx.moveTo(3, -1 + respirar);
    ctx.bezierCurveTo(5 + mirar, -3, 1 + mirar, cabeza.y + 2, cabeza.x, cabeza.y);
    ctx.strokeStyle = negro; ctx.lineWidth = 3.7; ctx.stroke();
    ctx.strokeStyle = blanco; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.save(); ctx.translate(cabeza.x, cabeza.y);
    ctx.rotate((Math.sin(tiempo * 0.23 + ave.fase) * 0.16 + acicalar * (1.9 + Math.sin(tiempo * 3) * 0.12) - estirar * 0.12) * (1 - duerme));
    ctx.beginPath(); ctx.ellipse(0, 0, 2.5, 1.8, -0.2, 0, TAU);
    ctx.fillStyle = blanco; ctx.fill(); ctx.strokeStyle = negro; ctx.lineWidth = 0.45; ctx.stroke();
    if (duerme < 0.8) {
      forma(ctx, [{ x: 2, y: -0.4 }, { x: 10, y: 1.1 }, { x: 2, y: 0.65 }], rojo);
    }
    if (duerme > 0.5 || Math.sin(tiempo * 0.72 + ave.fase) > 0.995) {
      linea(ctx, [{ x: 0, y: -0.1 }, { x: 1.1, y: 0.2 }], negro, 0.4);
    } else {
      ctx.beginPath(); ctx.arc(0.7, -0.3, 0.38, 0, TAU); ctx.fillStyle = negro; ctx.fill();
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  const cos = Math.cos(ave.rumbo), sin = Math.sin(ave.rumbo);
  const alabeo = ave.alabeo * (1 - pose.plegado);
  const cabeceo = limita(-ave.vy / 90, -0.24, 0.32);
  const proyecta = ([f, l, h]) => {
    const lateral = l * Math.cos(alabeo) - h * Math.sin(alabeo);
    const altura = l * Math.sin(alabeo) + h * Math.cos(alabeo);
    const frente = f * Math.cos(cabeceo) - altura * Math.sin(cabeceo);
    const z = f * Math.sin(cabeceo) + altura * Math.cos(cabeceo);
    return { x: frente * cos - lateral * sin, y: -frente * sin * 0.25 - lateral * cos * 0.3 - z };
  };
  const poligono = (puntos, relleno, borde = negro, grosor) => forma(ctx, puntos.map(proyecta), relleno, borde, grosor);
  const trazo = (puntos, color, ancho) => linea(ctx, puntos.map(proyecta), color, ancho);
  const ala = (lado) => {
    const angulo = pose.ala + lado * 0.025;
    const punto = (f, l, h = 0) => {
      const dentro = Math.min(l, 15), fuera = Math.max(0, l - 15);
      const extension = dentro * Math.cos(angulo) + fuera * Math.cos(angulo + pose.muneca);
      const elevacion = dentro * Math.sin(angulo) + fuera * Math.sin(angulo + pose.muneca);
      return [f * (1 - pose.plegado) - l * 0.25 * pose.plegado,
        lado * (extension * (1 - pose.plegado) + l * 0.06 * pose.plegado),
        (elevacion + h) * (1 - pose.plegado)];
    };
    poligono([[3, 2], [5, 8], [3, 15], [-1, 25], [-7, 34], [-12, 27], [-10, 15], [-6, 3]].map(([f, l]) => punto(f, l)), lado > 0 ? sombra : blanco);
    for (let i = 0; i < 8; i++) {
      const l = 23 + i * 1.32, f = -1 - i * 0.7;
      poligono([punto(f, l), punto(f - 7.7, l + 5.8), punto(f - 10, l + 4.2), punto(f - 3.7, l - 0.4)], negro, sombra, 0.28);
    }
    for (let i = 0; i < 10; i++) {
      const l = 5 + i * 1.9;
      poligono([punto(-2, l), punto(-9.5, l + 1.9), punto(-11, l + 0.45), punto(-3, l - 0.8)], negro, sombra, 0.25);
      trazo([punto(1, l), punto(-3.5, l + 1.5)], sombra, 0.28);
    }
  };
  for (const lado of [-1, 1]) {
    const doblado = pose.patas;
    trazo([[-5, lado * 1.1, -1], [-19 + 15 * doblado, lado * 1.4, -2 - 5 * doblado],
      [-28 + 29 * doblado, lado * 1.7, -2 - 10 * doblado]], rojo, 0.75);
    trazo([[-28 + 29 * doblado, lado * 1.7, -2 - 10 * doblado], [-29 + 33 * doblado, lado * 2.4, -2.4 - 10 * doblado]], rojo, 0.5);
  }
  poligono([[-4, -2, 0], [-13, -3.5, 0], [-15, 0, 0], [-13, 3.5, 0], [-4, 2, 0]], blanco);
  const lejano = cos >= 0 ? 1 : -1;
  ala(lejano);
  poligono([[-9, 0, 0], [-5, -3, 1], [4, -3, 2], [8, 0, 3], [4, 3, 2], [-5, 3, 1]], blanco);
  const cuello = [[5, 0, 2], [10 - 6 * pose.plegado, 0, 3 + 3 * pose.plegado], [19 - 15 * pose.plegado, 0, 4 + 8 * pose.plegado]];
  trazo(cuello, negro, 3.6); trazo(cuello, blanco, 2.6);
  ala(-lejano);
  const f = 20 - 15.5 * pose.plegado, h = 4.7 + 7 * pose.plegado;
  const cabeza = proyecta([f, 0, h]);
  ctx.beginPath(); ctx.ellipse(cabeza.x, cabeza.y, 2.3, 1.85, 0, 0, TAU);
  ctx.fillStyle = blanco; ctx.fill(); ctx.strokeStyle = negro; ctx.lineWidth = 0.4; ctx.stroke();
  poligono([[f + 1.8, 0.55, h + 0.2], [f + 11, 0, h - 0.9], [f + 1.8, -0.55, h - 0.65]], rojo, rojo, 0.25);
  const ojo = proyecta([f + 0.7, -0.6, h + 0.6]);
  ctx.beginPath(); ctx.arc(ojo.x, ojo.y, 0.38, 0, TAU); ctx.fillStyle = negro; ctx.fill();
  ctx.restore();
}
