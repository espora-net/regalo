import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const require = createRequire(new URL("../api/package.json", import.meta.url));
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const PAGINA = process.env.PAGINA || "/es/index.html";
const SALIDA = resolve(process.env.SALIDA || new URL("../api/test-output/plaza/", import.meta.url).pathname);
const TOMAS = [
  ["primavera", "2026-04-16T12:00:00Z", "dia", "primavera"],
  ["verano", "2026-06-30T12:00:00Z", "dia", "verano"],
  ["otono", "2026-10-28T12:00:00Z", "dia", "otono"],
  ["invierno", "2026-01-15T12:00:00Z", "dia", "invierno"],
  ["noche", "2026-11-25T23:00:00Z", "noche", "otono"],
  ["amanecer", "2026-03-20T06:50:00Z", "amanecer", "invierno"],
];
await mkdir(SALIDA, { recursive: true });
const browser = await chromium.launch();
const problemas = [];
const datos = [];
const huella = (canvas) => {
  const d = canvas.toDataURL("image/png");
  let h = 2166136261;
  for (let i = 0; i < d.length; i += 32) h = Math.imul(h ^ d.charCodeAt(i), 16777619);
  return h >>> 0;
};

async function abrir({ fecha, movil = false, reducido = false, zona = "Europe/Madrid", bloquear = false, javascript = true }) {
  const contexto = await browser.newContext({
    viewport: movil ? { width: 390, height: 844 } : { width: 1536, height: 1100 },
    deviceScaleFactor: movil ? 2 : 1, timezoneId: zona,
    reducedMotion: reducido ? "reduce" : "no-preference", javaScriptEnabled: javascript,
  });
  const page = await contexto.newPage();
  if (javascript) await page.clock.setFixedTime(new Date(fecha));
  const errores = [], csp = [];
  page.on("console", (mensaje) => { if (mensaje.type() === "error" || mensaje.type() === "warning") errores.push(mensaje.text()); });
  page.on("pageerror", (error) => errores.push(error.message));
  page.on("response", (r) => { if (r.status() >= 400) errores.push(`${r.status()} ${r.url()}`); });
  await contexto.exposeFunction("registrarCSP", (violacion) => csp.push(violacion));
  await contexto.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => window.registrarCSP(`${e.violatedDirective}: ${e.blockedURI}`)));
  if (bloquear) await page.route("**/plaza/catalogo-estrellas.json", (ruta) => ruta.fulfill({ status: 503, body: "Fallo de prueba" }));
  await page.goto(BASE + PAGINA, { waitUntil: "load" });
  await page.locator(".pie").scrollIntoViewIfNeeded();
  if (javascript && !bloquear) await page.waitForSelector(".plaza[data-lista]");
  return { contexto, page, errores, csp };
}

try {
  for (const [nombre, fecha, momento, estacion] of TOMAS) {
    const { contexto, page, errores, csp } = await abrir({ fecha, reducido: true });
    try {
      const canvas = page.locator(".plaza canvas");
      assert.equal(await canvas.getAttribute("data-momento"), momento);
      assert.equal(await canvas.getAttribute("data-estacion"), estacion);
      if (momento === "noche") assert.ok((await canvas.getAttribute("data-aves")).split(",").every((v) => v === "dormida"));
      const captura = await canvas.evaluate(huella);
      await page.waitForTimeout(300);
      assert.equal(await canvas.evaluate(huella), captura, "El movimiento reducido debe conservar un fotograma");
      assert.equal(await page.locator("[style]").count(), 0);
      assert.equal(await page.locator("script:not([src])").count(), 0);
      const excesoHorizontal = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(excesoHorizontal <= 0, `Desbordamiento horizontal: ${excesoHorizontal} px`);
      await page.locator(".pie").screenshot({ path: `${SALIDA}/${nombre}.png` });
      if (nombre === "verano" && process.env.POSTER === "1") {
        const png = await canvas.evaluate((c) => c.toDataURL("image/png").split(",")[1]);
        await writeFile(`${SALIDA}/plaza-poster.png`, Buffer.from(png, "base64"));
      }
      assert.deepEqual(errores, []); assert.deepEqual(csp, []);
      datos.push({ toma: nombre, momento, estacion, aves: await canvas.getAttribute("data-aves") });
    } finally { await contexto.close(); }
  }

  for (const movil of [false, true]) {
    const { contexto, page, errores, csp } = await abrir({ fecha: "2026-06-30T12:00:00Z", movil });
    try {
      const canvas = page.locator(".plaza canvas");
      const f = Number(await canvas.getAttribute("data-fotograma"));
      assert.ok((await canvas.getAttribute("data-aves")).split(",").every((v) => v === "posada"));
      const antes = await canvas.evaluate(huella);
      await page.waitForTimeout(1500);
      const fotogramas = Number(await canvas.getAttribute("data-fotograma")) - f;
      assert.ok(fotogramas >= 20 && fotogramas <= 50, `Cadencia inesperada: ${fotogramas} fotogramas / 1.5 s`);
      assert.notEqual(await canvas.evaluate(huella), antes, "Debe haber movimiento real, no solo callbacks");
      await page.locator(".plaza-pausa").click();
      await page.waitForTimeout(150);
      const congelado = await canvas.evaluate(huella);
      const fPausa = await canvas.getAttribute("data-fotograma");
      await page.waitForTimeout(400);
      assert.equal(await canvas.evaluate(huella), congelado);
      assert.equal(await canvas.getAttribute("data-fotograma"), fPausa);
      const mando = page.locator('.plaza-hora input[type="range"]');
      const relojReal = await page.evaluate(() => Date.now());
      await mando.press("Home");
      await page.waitForFunction(() => document.querySelector(".plaza-hora").dataset.simulada === "true"
        && document.querySelector(".plaza canvas").dataset.momento === "noche");
      assert.equal(await page.locator(".plaza-hora output").textContent(), "00:00");
      assert.ok((await canvas.getAttribute("data-aves")).split(",").every((v) => v === "dormida"));
      assert.equal(await page.locator(".plaza").getAttribute("data-pausa"), "true");
      const nochePausa = await canvas.evaluate(huella);
      await page.waitForTimeout(300);
      assert.equal(await canvas.evaluate(huella), nochePausa, "Simular la hora no debe quitar la pausa");
      await page.locator(".pie").screenshot({ path: `${SALIDA}/hora-noche-${movil ? "movil" : "escritorio"}.png` });
      await mando.press("ArrowRight");
      await page.waitForFunction(() => document.querySelector(".plaza-hora output").textContent === "00:05");
      await mando.press("PageUp");
      await page.waitForFunction(() => document.querySelector(".plaza-hora output").textContent === "01:05");
      assert.equal(await page.evaluate(() => Date.now()), relojReal, "La simulacion no debe cambiar el reloj de Regalo");
      await page.locator(".plaza-ahora").click();
      await page.waitForFunction(() => document.querySelector(".plaza-hora").dataset.simulada === "false"
        && document.querySelector(".plaza canvas").dataset.momento === "dia");
      assert.equal(await page.locator(".plaza-hora output").textContent(), "14:00");
      assert.ok((await canvas.getAttribute("data-aves")).split(",").every((v) => v === "posada"));
      await page.locator(".plaza-detalle summary").click();
      assert.ok(await page.locator(".plaza-detalle").getAttribute("open") !== null);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".plaza-detalle").getAttribute("open"), null);
      await page.locator(".plaza").screenshot({ path: `${SALIDA}/verano-${movil ? "movil" : "escritorio"}.png` });
      await page.locator(".plaza-pausa").click();
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForFunction(() => document.querySelector(".plaza").dataset.activa === "false");
      const fFuera = await canvas.getAttribute("data-fotograma");
      await page.waitForTimeout(400);
      assert.equal(await canvas.getAttribute("data-fotograma"), fFuera, "Fuera de pantalla no debe consumir fotogramas");
      await canvas.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector(".plaza").dataset.activa === "true");
      await page.emulateMedia({ reducedMotion: "reduce" });
      // Una eleccion manual prevalece; una pagina nueva respeta la preferencia del sistema.
      const lenguajes = await page.locator("[data-idioma]").count();
      if (lenguajes) {
        await mando.press("Home");
        await page.waitForFunction(() => document.querySelector(".plaza-hora").dataset.simulada === "true");
        await page.locator('[data-idioma="es"]').click();
        await page.locator('[data-idioma="en"]').click();
        await page.waitForFunction(() => document.querySelector(".plaza-detalle summary").textContent === "About the landscape");
        assert.equal(await page.locator(".plaza-hora label").textContent(), "Alcalá time");
        assert.equal(await page.locator(".plaza-ahora").textContent(), "Now");
        assert.equal(await page.locator(".plaza-hora output").textContent(), "00:00");
      }
      assert.deepEqual(errores, []); assert.deepEqual(csp, []);
      datos.push({ dispositivo: movil ? "movil" : "escritorio", fotogramasEn1_5s: fotogramas, pausa: "correcta",
        horaSimulada: "noche, teclado y vuelta a la hora real", relojDeRegalo: "sin cambios", fueraDePantalla: "sin fotogramas" });
    } finally { await contexto.close(); }
  }

  const huellas = [];
  for (const zona of ["Asia/Tokyo", "America/Los_Angeles"]) {
    const { contexto, page, errores, csp } = await abrir({ fecha: "2026-11-25T23:00:00Z", reducido: true, zona });
    await page.locator('.plaza-hora input[type="range"]').press("End");
    await page.waitForFunction(() => document.querySelector(".plaza-hora").dataset.simulada === "true");
    huellas.push(await page.locator("canvas").evaluate(huella));
    assert.deepEqual(errores, []); assert.deepEqual(csp, []);
    await contexto.close();
  }
  assert.equal(huellas[0], huellas[1], "El cielo de Alcala no debe cambiar con la zona horaria del visitante");

  const fallo = await abrir({ fecha: "2026-06-30T12:00:00Z", bloquear: true });
  try {
    await fallo.page.waitForSelector(".plaza-barra[data-error]");
    assert.equal(await fallo.page.locator(".plaza[data-lista]").count(), 0);
    assert.equal(await fallo.page.locator(".pie-grabado").evaluate((e) => getComputedStyle(e).opacity), "1");
    assert.ok(await fallo.page.locator(".pie-grabado img").evaluate((e) => e.complete && e.naturalWidth > 0));
    assert.ok(fallo.errores.some((e) => e.includes("[espora/plaza]")));
    assert.deepEqual(fallo.csp, []);
    datos.push({ falloCatalogo: "error visible y grabado conservado" });
  } finally { await fallo.contexto.close(); }

  const estatico = await abrir({ fecha: "2026-06-30T12:00:00Z", javascript: false });
  try {
    assert.equal(await estatico.page.locator("canvas").count(), 0);
    assert.ok(await estatico.page.locator(".pie-grabado img").evaluate((e) => e.complete && e.naturalWidth > 0));
    await estatico.page.locator(".pie").screenshot({ path: `${SALIDA}/sin-javascript.png` });
  } finally { await estatico.contexto.close(); }
} catch (error) {
  problemas.push(error.stack);
} finally {
  await browser.close();
  await writeFile(`${SALIDA}/resultado.json`, JSON.stringify({ datos, problemas }, null, 2));
}
for (const dato of datos) console.log(JSON.stringify(dato));
if (problemas.length) {
  console.error(problemas.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Plaza: estaciones, cielo sur, movimiento, pausa, hora simulada, zona horaria, CSP y fallback correctos.");
}
