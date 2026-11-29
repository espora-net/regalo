// Albedo LRO sobre una esfera: la luz y el terminador usan la fase topocéntrica, no una textura de «luna llena» recortada.
const RAD = Math.PI / 180;
const limitar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function luzLunar(x, y, fraccion, angulo) {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const lz = 2 * fraccion - 1, lateral = Math.sqrt(Math.max(0, 1 - lz * lz)), a = (angulo ?? 90) * RAD;
  return x * lateral * Math.sin(a) + y * lateral * Math.cos(a) + z * lz;
}

export function pintarDiscoLunar(mapa, luna, oscuridad, diametro = 160) {
  const pixeles = new Uint8ClampedArray(diametro * diametro * 4);
  const polo = (luna.anguloPolo ?? 0) * RAD;
  const lat = (luna.libracion?.latitud ?? 0) * RAD, lon = (luna.libracion?.longitud ?? 0) * RAD;
  const cp = Math.cos(polo), sp = Math.sin(polo), cb = Math.cos(lat), sb = Math.sin(lat), cl = Math.cos(lon), sl = Math.sin(lon);
  const muestra = (u, v, canal) => {
    const px = u * mapa.width - .5, py = limitar(v * mapa.height - .5, 0, mapa.height - 1);
    const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
    const color = (x, y) => mapa.data[(y * mapa.width + (x + mapa.width) % mapa.width) * 4 + canal];
    return (color(ix, iy) * (1 - fx) + color(ix + 1, iy) * fx) * (1 - fy)
      + (color(ix, Math.min(iy + 1, mapa.height - 1)) * (1 - fx) + color(ix + 1, Math.min(iy + 1, mapa.height - 1)) * fx) * fy;
  };
  for (let fila = 0; fila < diametro; fila++) {
    const y = 1 - 2 * (fila + .5) / diametro;
    for (let col = 0; col < diametro; col++) {
      const x = 2 * (col + .5) / diametro - 1, r2 = x * x + y * y;
      if (r2 >= 1) continue;
      const z = Math.sqrt(1 - r2), norteX = x * cp - y * sp, norteY = x * sp + y * cp;
      const gx = z * cb * cl - norteX * sl - norteY * sb * cl;
      const gy = z * cb * sl + norteX * cl - norteY * sb * sl;
      const gz = z * sb + norteY * cb;
      const u = (Math.atan2(gy, gx) + Math.PI) / (2 * Math.PI), v = .5 - Math.asin(limitar(gz, -1, 1)) / Math.PI;
      const luz = luzLunar(x, y, luna.fraccionIluminada, luna.anguloIluminacion);
      // Lommel-Seeliger + una parte difusa: la Luna llena no tiene el borde negro de una pelota lambertiana.
      const brillo = luz > 0 ? .78 * 2 * luz / (luz + z) + .22 * luz : .3;
      const alfa = luz > 0 ? 1 : .12 * oscuridad * (1 - luna.fraccionIluminada) ** 2;
      const i = (fila * diametro + col) * 4;
      for (let c = 0; c < 3; c++) pixeles[i + c] = muestra(u, v, c) * brillo * 1.22;
      pixeles[i + 3] = 255 * alfa * limitar((1 - r2) * diametro / 2);
    }
  }
  return pixeles;
}

let mapaPromesa;
const superficies = new WeakMap();
export function crearSuperficieLunar(grupo) {
  if (superficies.has(grupo)) return superficies.get(grupo);
  const doc = grupo.ownerDocument, lienzo = doc.createElement("canvas");
  lienzo.width = lienzo.height = 160;
  const ctx = lienzo.getContext("2d");
  const imagen = doc.createElementNS("http://www.w3.org/2000/svg", "image");
  imagen.setAttribute("class", "luna-superficie");
  for (const [k, v] of Object.entries({ x: -40, y: -40, width: 80, height: 80 })) imagen.setAttribute(k, v);
  grupo.querySelector(".luna-disco").append(imagen);
  let mapa, ultimo;
  const pintar = (luna, oscuridad) => {
    ultimo = [luna, oscuridad];
    if (!mapa) return;
    ctx.putImageData(new ImageData(pintarDiscoLunar(mapa, luna, oscuridad), 160, 160), 0, 0);
    imagen.setAttribute("href", lienzo.toDataURL("image/png"));
    // Conserva la fase de tinta clara y su velo: la textura matiza el dibujo, no lo sustituye por una foto opaca.
    imagen.setAttribute("opacity", (.08 + .22 * oscuridad).toFixed(3));
    grupo.dataset.textura = "lista";
  };
  grupo.dataset.textura = "cargando";
  mapaPromesa ||= (async () => {
    const fuente = new Image();
    fuente.src = new URL("./vendor/luna-lro/albedo.webp", import.meta.url).href;
    await fuente.decode();
    const c = doc.createElement("canvas");
    c.width = fuente.naturalWidth; c.height = fuente.naturalHeight;
    const contexto = c.getContext("2d", { willReadFrequently: true });
    contexto.drawImage(fuente, 0, 0);
    return contexto.getImageData(0, 0, c.width, c.height);
  })();
  mapaPromesa.then((m) => { mapa = m; if (ultimo) pintar(...ultimo); }, (error) => {
    grupo.dataset.textura = "error";
    console.warn("No se pudo cargar la textura lunar; se conserva la fase sin textura.", error);
  });
  superficies.set(grupo, pintar);
  return pintar;
}
