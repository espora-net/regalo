// Pruebas de extremo a extremo: la web de verdad (copia de web/ apuntando a la API local) en Chromium contra
// «wrangler dev» con D1 local. Recorre: crear → invitar → apuntarse tres → añadir una a mano → exclusión → sorteo
// → cada cual abre su sobre. En escritorio y móvil en castellano, y en escritorio en inglés (con cambio de idioma).
// Falla si hay errores en la consola, excepciones o infracciones de la CSP, o si algún token sale fuera del fragmento.
//
// Uso (desde api/):  npm run test:e2e        Variables: E2E_PASES=escritorio,movil,ingles  E2E_CAPTURAS=dir
//                    npm run local           Solo arranca la web y la API locales para probar a mano (Ctrl+C para parar).

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { t } from "../../../web/js/idioma.js";

const DIR_API = fileURLToPath(new URL("../../", import.meta.url));
const DIR_WEB = resolve(DIR_API, "../web");
const TRABAJO = join(DIR_API, ".e2e");
const COPIA = join(TRABAJO, "web");
const ESTADO = join(TRABAJO, "estado");
const CAPTURAS = resolve(process.env.E2E_CAPTURAS ?? join(DIR_API, "test-output", "capturas"));
const PUERTO_API = Number(process.env.E2E_PUERTO_API ?? 8791);
const PUERTO_WEB = Number(process.env.E2E_PUERTO_WEB ?? 8792);
const API_PRODUCCION = "https://regalo-api.carlos-hm.workers.dev";
// Producción (E2E_PRODUCCION=1): la web publicada y la API real, con la clave de creación en E2E_CLAVE.
// Cada pase borra su sorteo al terminar, también si falla.
const PRODUCCION = process.env.E2E_PRODUCCION === "1";
const API = PRODUCCION ? API_PRODUCCION : `http://127.0.0.1:${PUERTO_API}`;
const WEB = PRODUCCION ? (process.env.E2E_WEB ?? "https://regalo.espora.net") : `http://127.0.0.1:${PUERTO_WEB}`;
const CLAVE = PRODUCCION ? (process.env.E2E_CLAVE ?? "") : `e2e-${randomBytes(12).toString("hex")}`;
const WRANGLER = join(DIR_API, "node_modules", ".bin", "wrangler");
const ENTORNO = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" };
const RE_401 = /status of 401/;

const ESCRITORIO = { viewport: { width: 1280, height: 800 } };
const MOVIL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const PASES = [
  {
    nombre: "escritorio", lengua: "es", locale: "es-ES", ...ESCRITORIO, evento: "Navidad en casa de los abuelos",
    personas: ["Ana", "Bruno", "Carmen"], aMano: "Abuela Pilar", copia: true, borra: true,
    ideas: ["Un libro de cocina de cuchara", "Calcetines de lana gorditos"],
  },
  {
    nombre: "movil", lengua: "es", locale: "es-ES", ...MOVIL, reducedMotion: "reduce", tema: "reyes", evento: "Reyes con los primos",
    personas: ["Lucía", "Mateo", "Óscar"], aMano: "Tío Julián", ideas: ["Una taza grande", "Puzle de 1000 piezas"],
  },
  {
    nombre: "ingles", lengua: "en", locale: "en-US", ...ESCRITORIO, tema: "jersey", grupo: "trabajo", evento: "Christmas with the cousins",
    personas: ["Alice", "Ben", "Chloe"], aMano: "Grandma Pat", cambiaIdioma: true, ideas: ["A cookbook", "Warm woolly socks"],
  },
];

// ---------- Preparación: web con la API local, servidor estático y wrangler dev ----------

function preparaWeb() {
  rmSync(TRABAJO, { recursive: true, force: true });
  mkdirSync(TRABAJO, { recursive: true });
  cpSync(DIR_WEB, COPIA, { recursive: true });
  const config = join(COPIA, "config.js");
  const js = readFileSync(config, "utf8");
  assert.ok(js.includes(API_PRODUCCION), "config.js no apunta a la API de producción");
  writeFileSync(config, js.replace(API_PRODUCCION, API));
  const indice = join(COPIA, "index.html");
  const html = readFileSync(indice, "utf8");
  const csp = `connect-src 'self' ${API_PRODUCCION};`;
  assert.ok(html.includes(csp), "la CSP de index.html no tiene la API de producción");
  writeFileSync(indice, html.replace(csp, `connect-src 'self' ${API};`));
}

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".avif": "image/avif", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8",
};

function servidorWeb() {
  const servidor = createServer((req, res) => {
    const ruta = decodeURIComponent(new URL(req.url, WEB).pathname);
    const fichero = resolve(COPIA, `.${ruta.endsWith("/") ? `${ruta}index.html` : ruta}`);
    if (!fichero.startsWith(COPIA + sep)) return res.writeHead(403).end();
    let cuerpo;
    try {
      cuerpo = readFileSync(fichero);
    } catch {
      return res.writeHead(404, { "content-type": "text/plain" }).end("no existe");
    }
    res.writeHead(200, { "content-type": TIPOS[extname(fichero)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(cuerpo);
  });
  return new Promise((ok) => servidor.listen(PUERTO_WEB, "127.0.0.1", () => ok(servidor)));
}

async function arrancaApi() {
  execFileSync(WRANGLER, ["d1", "migrations", "apply", "regalo", "--local", "--persist-to", ESTADO], { cwd: DIR_API, env: ENTORNO, stdio: "pipe" });
  const log = openSync(join(TRABAJO, "wrangler.log"), "w");
  const argumentos = [
    "dev", "--ip", "127.0.0.1", "--port", String(PUERTO_API), "--inspector-port", String(PUERTO_API + 100), "--persist-to", ESTADO,
    "--var", `CLAVE_CREADOR:${CLAVE}`, "--var", `ORIGENES:${WEB}`, "--show-interactive-dev-session=false",
  ];
  const proceso = spawn(WRANGLER, argumentos, { cwd: DIR_API, env: ENTORNO, stdio: ["ignore", log, log], detached: true });
  proceso.unref();
  const limite = Date.now() + 90_000;
  while (Date.now() < limite) {
    if (proceso.exitCode !== null) throw new Error(`wrangler dev ha terminado (${proceso.exitCode}); mira api/.e2e/wrangler.log`);
    try {
      const r = await fetch(`${API}/api/salud`);
      if (r.ok) return proceso;
    } catch {
      // todavía arrancando
    }
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw new Error("wrangler dev no responde; mira api/.e2e/wrangler.log");
}

// ---------- Un pase completo ----------

let organizando = null;

async function borraPorApi(enlace) {
  const token = /#o=([A-Za-z0-9_-]{43})$/.exec(enlace)?.[1];
  if (!token) return;
  const r = await fetch(`${API}/api/organizar`, { method: "DELETE", headers: { "x-regalo-organizador": token, origin: WEB } });
  console.log(`  · limpieza: DELETE /api/organizar → ${r.status}`);
}

async function pase(navegador, p) {
  const tx = (clave, params) => t(clave, params, p.lengua);
  const errores = [];
  const secretos = new Set();
  const contextos = [];
  let permitidos = [];
  let numero = 0;
  const paso = (texto) => console.log(`  · ${texto}`);

  const nuevaPagina = async (quien) => {
    const contexto = await navegador.newContext({
      viewport: p.viewport, isMobile: p.isMobile ?? false, hasTouch: p.hasTouch ?? false, deviceScaleFactor: p.deviceScaleFactor ?? 1,
      locale: p.locale, reducedMotion: p.reducedMotion ?? "no-preference",
    });
    contexto.setDefaultTimeout(15_000);
    await contexto.addInitScript(() =>
      document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`)),
    );
    if (p.tema) await contexto.addInitScript((tema) => localStorage.setItem("regalo:tema", tema), p.tema);
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    pagina.on("console", (m) => {
      if (m.type() === "error" && !permitidos.some((re) => re.test(m.text()))) errores.push(`[${quien}] consola: ${m.text()}`);
    });
    pagina.on("pageerror", (e) => errores.push(`[${quien}] excepción: ${e.message}`));
    pagina.on("request", (r) => {
      const url = r.url().split("#")[0];
      for (const s of secretos) if (url.includes(s)) errores.push(`[${quien}] un token ha salido del fragmento: ${url.slice(0, 50)}…`);
      if (url.startsWith(API) && r.headers().referer) errores.push(`[${quien}] se ha mandado Referer a la API`);
    });
    return pagina;
  };

  const titulo = (pagina, texto) => pagina.locator("h1", { hasText: texto }).waitFor();
  const aviso = (pagina, texto) => pagina.locator("#avisos", { hasText: texto }).waitFor();
  const token = (enlace) => {
    const m = /#[oip]=([A-Za-z0-9_-]{43})$/.exec(enlace);
    assert.ok(m, `enlace raro: ${enlace}`);
    secretos.add(m[1]);
    return enlace;
  };
  const captura = async (pagina, nombre) => {
    await pagina.evaluate(async () => {
      for (const img of document.querySelectorAll('img[loading="lazy"]')) img.loading = "eager";
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode().catch(() => null)));
    });
    await pagina.waitForTimeout(p.reducedMotion === "reduce" ? 100 : 800);
    await pagina.screenshot({ path: join(CAPTURAS, `${p.nombre}-${String(++numero).padStart(2, "0")}-${nombre}.png`), fullPage: true });
  };
  const enfocado = (pagina) => pagina.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id ?? ""}`);

  // Portada e idioma
  const org = await nuevaPagina("organiza");
  await org.goto(`${WEB}/`);
  await titulo(org, tx("inicio.titulo"));
  assert.equal(await org.getAttribute("html", "lang"), p.lengua, "idioma inicial");
  if (p.cambiaIdioma) {
    await org.click('[data-idioma="es"]');
    await titulo(org, t("inicio.titulo", {}, "es"));
    assert.equal(await org.getAttribute("html", "lang"), "es");
    await org.reload();
    await titulo(org, t("inicio.titulo", {}, "es"));
    assert.equal(await org.getAttribute("[data-idioma='es']", "aria-pressed"), "true", "el idioma elegido se recuerda");
    await org.click('[data-idioma="en"]');
    await titulo(org, tx("inicio.titulo"));
    assert.equal(await org.getAttribute("html", "lang"), "en");
    assert.match(await org.title(), /Secret Santa · Regalo/);
    paso("idioma: detecta inglés, cambia a castellano, lo recuerda y vuelve");
  }
  await captura(org, "portada");

  // Crear
  await org.click('a[href="#crear"]');
  await titulo(org, tx("crear.titulo"));
  assert.equal(await enfocado(org), "H1#", "el foco va al título al cambiar de vista");
  const nombreEvento = org.getByLabel(tx("crear.nombre"), { exact: true });
  await nombreEvento.fill(p.evento);
  if (p.cambiaIdioma) {
    await org.click('[data-idioma="es"]');
    await org.getByLabel(t("crear.nombre", {}, "es"), { exact: true }).waitFor();
    assert.equal(await org.getByLabel(t("crear.nombre", {}, "es"), { exact: true }).inputValue(), p.evento, "cambiar de idioma no borra lo escrito");
    await org.click('[data-idioma="en"]');
    await nombreEvento.waitFor();
    paso("cambiar de idioma a mitad de formulario conserva lo escrito");
  }
  const fecha = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  await org.getByLabel(tx("crear.fecha")).fill(fecha);
  await org.getByLabel(tx("crear.presupuesto")).fill(p.lengua === "es" ? "unos 30 €" : "about £25");
  const grupo = p.grupo ?? "familia";
  if (grupo !== "familia") await org.click(`label[data-grupo="${grupo}"]`);
  await org.getByLabel(tx(`crear.mensaje.${grupo}`)).fill(
    p.lengua === "es" ? "Comemos el 25 a las dos en casa.\nLista de la compra: https://example.com/comida" : "Lunch on the 25th at two.\nShopping list: https://example.com/lunch",
  );
  const clave = org.getByLabel(tx("crear.clave"), { exact: true });
  await clave.fill("una-clave-equivocada");
  permitidos = [RE_401];
  await org.getByRole("button", { name: tx("crear.enviar") }).click();
  await org.locator("[role=alert]", { hasText: tx("error.clave_creador") }).waitFor();
  await org.waitForTimeout(150);
  permitidos = [];
  paso("clave de creación equivocada → error claro");
  assert.equal(await org.locator("html").getAttribute("data-tema"), p.tema ?? "espora");
  await captura(org, "crear");
  await clave.fill(CLAVE);
  if (p.isMobile) await org.getByLabel(tx("crear.recordar")).check();
  await org.getByRole("button", { name: tx("crear.enviar") }).click();
  await titulo(org, tx("crear.hecho_titulo"));
  const [enlaceOrg, enlaceInv] = await org.locator("input.enlace").evaluateAll((xs) => xs.map((x) => x.value));
  token(enlaceOrg);
  token(enlaceInv);
  organizando = enlaceOrg;
  assert.ok(enlaceOrg.includes("#o=") && enlaceInv.includes("#i="));
  if (p.copia) {
    await org.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: WEB });
    await org.getByRole("button", { name: tx("enlace.copiar") }).first().click();
    await aviso(org, tx("enlace.copiado"));
    assert.equal(await org.evaluate(() => navigator.clipboard.readText()), enlaceOrg);
    paso("copiar enlace");
  }
  await captura(org, "creado");
  paso("sorteo creado");

  await org.getByRole("link", { name: tx("crear.ir_organizar") }).click();
  await titulo(org, p.evento);

  // Apuntarse por la invitación
  const personas = [];
  for (const [i, nombre] of p.personas.entries()) {
    const pagina = await nuevaPagina(nombre);
    await pagina.goto(enlaceInv);
    await titulo(pagina, p.evento);
    assert.equal(await pagina.getAttribute("html", "lang"), p.lengua);
    if (i === 1) await captura(pagina, "invitacion");
    await pagina.getByLabel(tx("inv.nombre"), { exact: true }).fill(nombre);
    await pagina.getByLabel(tx("ideas.etiqueta")).fill([...p.ideas, `https://example.com/ideas/${encodeURIComponent(nombre)}`].join("\n"));
    await pagina.getByRole("button", { name: tx("inv.enviar") }).click();
    await titulo(pagina, tx("inv.hecho_titulo", { nombre }));
    if (i === 0) await captura(pagina, "apuntado");
    const enlace = token(await pagina.locator("input.enlace").first().inputValue());
    assert.ok(enlace.includes("#p="));
    await pagina.getByRole("link", { name: tx("inv.ir_a_mi_pagina") }).click();
    await titulo(pagina, p.evento);
    await pagina.getByText(tx("part.espera_titulo")).waitFor();
    if (i === 0) await captura(pagina, "participante-espera");
    personas.push({ nombre, pagina, enlace });
  }
  paso(`${personas.length} personas apuntadas por la invitación`);

  // Nombre repetido (sin mayúsculas ni tildes)
  {
    const pagina = await nuevaPagina("repetida");
    await pagina.goto(enlaceInv);
    await titulo(pagina, p.evento);
    const parecido = p.personas[0].toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    await pagina.getByLabel(tx("inv.nombre"), { exact: true }).fill(parecido);
    await pagina.getByRole("button", { name: tx("inv.enviar") }).click();
    await pagina.locator("[role=alert]", { hasText: tx("error.repetido", { nombre: parecido }) }).waitFor();
    await pagina.close();
    paso("nombre repetido rechazado");
  }

  // Organizar: añadir a mano, exclusión, sorteo
  await org.reload();
  await titulo(org, p.evento);
  assert.equal(await org.locator(".persona").count(), 3);
  await org.locator("summary", { hasText: tx("org.anadir") }).click();
  await org.getByLabel(tx("org.anadir_nombre"), { exact: true }).fill(p.aMano);
  await org.getByLabel(tx("org.anadir_ideas")).fill(p.ideas[0]);
  await org.getByRole("button", { name: tx("org.anadir_enviar"), exact: true }).click();
  await org.locator("#enlace-nuevo").waitFor();
  assert.equal(await enfocado(org), "DIV#enlace-nuevo", "el foco va al enlace recién creado");
  const enlaceAMano = token(await org.locator("#enlace-nuevo input.enlace").inputValue());
  await org.getByRole("button", { name: tx("org.enlace_listo") }).click();
  await org.locator("#enlace-nuevo").waitFor({ state: "detached" });
  assert.equal(await org.locator(".persona").count(), 4);
  paso("persona añadida a mano (enlace mostrado una vez)");

  const [a, b] = p.personas;
  await org.locator("#excl-a").selectOption({ label: a });
  await org.locator("#excl-b").selectOption({ label: b });
  await org.getByRole("button", { name: tx("org.excl_anadir") }).click();
  await org.locator(".exclusiones li").waitFor();
  paso(`exclusión ${a} ⇄ ${b}`);
  await org.locator("dd", { hasText: tx(`grupo.${p.grupo ?? "familia"}`) }).first().waitFor();
  await captura(org, "organizar");

  await org.locator(".boton-sorteo").click();
  await org.locator("#dialogo[open]").waitFor();
  await captura(org, "confirmar-sorteo");
  await org.locator('#dialogo [data-respuesta="si"]').click();
  await org.locator(".estado-sorteo.hecho").waitFor();
  await aviso(org, tx("org.sorteado_ok"));
  paso("sorteo hecho");

  // Cada cual abre su sobre
  const todos = [...personas, { nombre: p.aMano, enlace: enlaceAMano }];
  const asignaciones = new Map();
  for (const [i, persona] of todos.entries()) {
    let pagina = persona.pagina;
    if (pagina) await pagina.reload();
    else {
      pagina = await nuevaPagina(persona.nombre);
      await pagina.goto(persona.enlace);
      persona.pagina = pagina;
    }
    await titulo(pagina, p.evento);
    await pagina.locator("#abrir").waitFor();
    if (i === 0) await captura(pagina, "participante-sobre");
    await pagina.locator("#abrir").click();
    await pagina.locator("#receptor").waitFor();
    assert.equal(await enfocado(pagina), "H2#receptor", "el foco va al nombre revelado");
    const receptor = (await pagina.locator("#receptor").textContent()).trim();
    asignaciones.set(persona.nombre, receptor);
    if (receptor !== p.aMano) {
      const enlace = pagina.locator(".carta .ideas a").first();
      assert.equal(await enlace.getAttribute("rel"), "noopener noreferrer nofollow");
      assert.equal(await enlace.getAttribute("target"), "_blank");
    }
    if (i === 0) {
      await pagina.waitForTimeout(400);
      await captura(pagina, "participante-revelado");
    }
  }
  const nombres = todos.map((x) => x.nombre);
  assert.deepEqual([...asignaciones.values()].sort(), [...nombres].sort(), "cada persona recibe exactamente un regalo");
  for (const [donante, receptor] of asignaciones) assert.notEqual(donante, receptor, `${donante} se regala a sí misma`);
  assert.notEqual(asignaciones.get(a), b, "exclusión no respetada");
  assert.notEqual(asignaciones.get(b), a, "exclusión no respetada");
  paso("todos abren su sobre: es un desarreglo válido y respeta la exclusión");

  // Las ideas siguen abiertas tras el sorteo y llegan a quien regala sin recargar su página.
  {
    const pagina = personas[0].pagina;
    const donante = todos.find((persona) => asignaciones.get(persona.nombre) === personas[0].nombre);
    const borrador = `${p.ideas[0]}\nUna idea todavía sin guardar`;
    const editor = donante.pagina.getByLabel(tx("part.mis_ideas_etiqueta"));
    await editor.fill(borrador);
    await pagina.getByLabel(tx("part.mis_ideas_etiqueta")).fill(`${p.ideas[1]}\nhttps://example.com/nueva`);
    await pagina.getByRole("button", { name: tx("part.guardar_ideas") }).click();
    await aviso(pagina, tx("part.ideas_guardadas"));
    await donante.pagina.getByRole("button", { name: tx("part.cerrar") }).click();
    await donante.pagina.locator("#abrir").click();
    await donante.pagina.locator('.carta .ideas a[href="https://example.com/nueva"]').waitFor();
    assert.equal(await donante.pagina.locator("#receptor").textContent(), personas[0].nombre, "editar ideas conserva la asignación");
    assert.equal(await editor.inputValue(), borrador, "reabrir el sobre no borra las ideas propias sin guardar");
    paso("ideas guardadas después de sortear; al reabrir el sobre llegan sin perder el borrador propio");

    await pagina.getByLabel(tx("part.mis_ideas_etiqueta")).fill(`${p.ideas[0]}\nhttps://example.com/ultima-hora`);
    await pagina.getByRole("button", { name: tx("part.guardar_ideas") }).click();
    await aviso(pagina, tx("part.ideas_guardadas"));
    await donante.pagina.getByRole("button", { name: tx("part.actualizar_ideas") }).click();
    await aviso(donante.pagina, tx("part.ideas_actualizadas"));
    await donante.pagina.locator('.carta .ideas a[href="https://example.com/ultima-hora"]').waitFor();
    assert.equal(await donante.pagina.locator("#receptor").textContent(), personas[0].nombre, "actualizar ideas conserva la asignación");
    assert.equal(await editor.inputValue(), borrador, "actualizar ideas no borra el borrador propio");
    assert.equal(donante.pagina.url(), donante.enlace, "el enlace personal sigue siendo el mismo");
    paso("actualizar ideas con el sobre abierto: últimas ideas, misma asignación, enlace y borrador");

    if (p.nombre === "escritorio") {
      await donante.pagina.route(`${API}/api/yo`, (ruta) =>
        ruta.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Prueba: servidor no disponible" }) }), { times: 1 });
      permitidos = [/status of 503/];
      await donante.pagina.getByRole("button", { name: tx("part.actualizar_ideas") }).click();
      await donante.pagina.locator(".carta [role=alert]").waitFor();
      assert.equal(await editor.inputValue(), borrador);
      await donante.pagina.getByRole("button", { name: tx("part.actualizar_ideas") }).click();
      await donante.pagina.locator(".carta [role=alert]").waitFor({ state: "hidden" });
      await aviso(donante.pagina, tx("part.ideas_actualizadas"));
      permitidos = [];
      paso("fallo de actualización visible; reintentar conserva el borrador y recupera las ideas");
    }
  }

  // Quien organiza ve que todo el mundo lo ha visto (y nada más)
  await org.reload();
  await org.locator(".estado-sorteo.hecho", { hasText: tx("org.estado_vistos", { n: 4, total: 4 }) }).waitFor();
  assert.equal(await org.locator(".etiqueta.visto").count(), 4);
  await captura(org, "organizar-sorteado");
  paso("organización: 4 de 4 han abierto su sobre");

  if (p.nombre === "escritorio") {
    const pagina = personas[1].pagina;
    const editor = pagina.getByLabel(tx("part.mis_ideas_etiqueta"));
    await editor.fill("Borrador que debe sobrevivir a un sorteo rehecho");
    await org.locator(".boton-sorteo").click();
    await org.locator('#dialogo[open] [data-respuesta="si"]').click();
    await aviso(org, tx("org.sorteado_ok"));
    await pagina.getByRole("button", { name: tx("part.actualizar_ideas") }).click();
    await pagina.locator("[role=alert]", { hasText: tx("part.sorteo_cambiado") }).waitFor();
    assert.equal(await pagina.locator("#receptor").count(), 0, "un sorteo rehecho no deja visible la asignación anterior");
    assert.equal(await editor.inputValue(), "Borrador que debe sobrevivir a un sorteo rehecho");
    paso("sorteo de prueba rehecho: se retira el sobre antiguo y se conserva el borrador");
  }

  // Portada con «mis sorteos» y enlace roto
  {
    const pagina = personas[0].pagina;
    await pagina.goto(`${WEB}/#`);
    await titulo(pagina, tx("inicio.titulo"));
    await pagina.locator(".mi-sorteo", { hasText: p.evento }).waitFor();
    await captura(pagina, "portada-mis-sorteos");
    await pagina.goto(`${WEB}/#p=corto`);
    await titulo(pagina, tx("roto.titulo"));
    paso("portada con los sorteos guardados; enlace incompleto");
  }

  if (p.borra || PRODUCCION) {
    await org.getByRole("button", { name: tx("org.borrar"), exact: true }).click();
    await org.locator("#dialogo[open]").waitFor();
    await org.locator('#dialogo [data-respuesta="si"]').click();
    await titulo(org, tx("inicio.titulo"));
    organizando = null;
    permitidos = [RE_401];
    const pagina = personas[1].pagina;
    await pagina.reload();
    await titulo(pagina, tx("roto.titulo"));
    await pagina.getByText(tx("roto.caducado")).waitFor();
    await captura(pagina, "enlace-caducado");
    await pagina.waitForTimeout(150);
    permitidos = [];
    paso("sorteo borrado: los enlaces dejan de funcionar");
  }

  for (const contexto of contextos) await contexto.close();
  assert.deepEqual(errores, [], "errores en el navegador");
}

// ---------- Principal ----------

const SERVIR = process.argv.includes("--servir");
const elegidos = process.env.E2E_PASES ? process.env.E2E_PASES.split(",") : PASES.map((p) => p.nombre);
let apiLocal;
let web;
let navegador;
let fallos = 0;
try {
  if (PRODUCCION) {
    assert.ok(CLAVE.length >= 20, "falta E2E_CLAVE (la clave de creación de producción)");
    if (SERVIR) throw new Error("--servir no tiene sentido con E2E_PRODUCCION=1");
    console.log(`Producción: ${WEB} → ${API}`);
  } else {
    preparaWeb();
    web = await servidorWeb();
    apiLocal = await arrancaApi();
  }
  if (SERVIR) {
    console.log(`Web: ${WEB}/\nAPI: ${API}\nClave de creación (local, de usar y tirar): ${CLAVE}\nCtrl+C para parar.`);
    await new Promise((ok) => {
      process.once("SIGINT", ok);
      process.once("SIGTERM", ok);
    });
  } else {
    rmSync(CAPTURAS, { recursive: true, force: true });
    mkdirSync(CAPTURAS, { recursive: true });
    navegador = await chromium.launch();
    for (const p of PASES.filter((x) => elegidos.includes(x.nombre))) {
      const inicio = Date.now();
      console.log(`▶ ${p.nombre} (${p.viewport.width}×${p.viewport.height}, ${p.lengua})`);
      try {
        await pase(navegador, p);
        console.log(`✔ ${p.nombre} (${((Date.now() - inicio) / 1000).toFixed(1)} s)`);
      } catch (err) {
        fallos++;
        console.error(`✖ ${p.nombre}:`, err);
      } finally {
        if (organizando) {
          await borraPorApi(organizando).catch((e) => console.error("  · limpieza fallida:", e.message));
          organizando = null;
        }
      }
    }
  }
} catch (err) {
  fallos++;
  console.error("✖ preparación:", err);
} finally {
  await navegador?.close();
  web?.close();
  if (apiLocal?.pid) {
    try {
      process.kill(-apiLocal.pid, "SIGTERM");
    } catch {
      // ya había terminado
    }
  }
}
if (fallos) console.log(`✖ ${fallos} pase(s) con fallos`);
else console.log(SERVIR ? "✔ parado" : `✔ todos los pases bien · capturas en ${CAPTURAS}`);
process.exit(fallos ? 1 : 0);
