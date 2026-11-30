import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { TEXTOS } from "../web/js/textos.js";
import { TEMAS } from "../web/js/tema.js";

const require = createRequire(new URL("../api/package.json", import.meta.url));
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8799";
const SALIDA = resolve(process.env.SALIDA || new URL("../api/test-output/aplicacion/", import.meta.url).pathname);
await mkdir(SALIDA, { recursive: true });
const browser = await chromium.launch();

try {
  for (const movil of [false, true]) {
    const contexto = await browser.newContext({
      viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      deviceScaleFactor: movil ? 2 : 1,
      timezoneId: "Europe/Madrid",
      colorScheme: "dark",
    });
    try {
      const pagina = await contexto.newPage();
      const errores = [], paisaje = [], csp = [];
      pagina.on("pageerror", (error) => errores.push(error.message));
      pagina.on("console", (mensaje) => { if (mensaje.type() === "error") errores.push(mensaje.text()); });
      pagina.on("request", (peticion) => {
        if (/\/estilo\/(?:plaza(?:\/|\.js)|pie\/|tema\.js)/.test(peticion.url())) paisaje.push(peticion.url());
      });
      await contexto.exposeFunction("registrarCSP", (v) => csp.push(v));
      await contexto.addInitScript(() => document.addEventListener("securitypolicyviolation",
        (e) => window.registrarCSP(`${e.violatedDirective}: ${e.blockedURI}`)));
      await pagina.clock.setFixedTime(new Date("2026-11-25T12:00:00Z"));
      await pagina.goto(BASE, { waitUntil: "load" });
      await pagina.locator("main h1").waitFor();
      const paleta = () => pagina.evaluate(() => {
        const estilo = getComputedStyle(document.body);
        return { fondo: estilo.backgroundColor, tinta: estilo.color, esquema: estilo.colorScheme };
      });
      const dia = await paleta();
      assert.equal(dia.esquema, "light", "Regalo mantiene su apariencia propia aunque el sistema este en modo oscuro");
      await pagina.clock.setFixedTime(new Date("2026-11-25T23:00:00Z"));
      await pagina.reload({ waitUntil: "load" });
      await pagina.locator("main h1").waitFor();
      assert.deepEqual(await paleta(), dia, "La hora no debe alterar la paleta de Regalo");
      for (const idioma of ["es", "en"]) {
        await pagina.locator(`[data-idioma="${idioma}"]`).click();
        assert.equal(await pagina.locator("html").getAttribute("lang"), idioma);
        await pagina.locator(".pie").scrollIntoViewIfNeeded();
        assert.equal(await pagina.locator(".pie-grabado, .plaza, .plaza-barra, canvas").count(), 0);
        assert.equal(await pagina.locator("[style], script:not([src])").count(), 0);
        assert.deepEqual(await paleta(), dia);
        const exceso = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(exceso <= 0, `Desbordamiento horizontal: ${exceso} px`);
        await pagina.screenshot({ path: `${SALIDA}/${movil ? "movil" : "escritorio"}-${idioma}.png`, fullPage: true, animations: "disabled" });
      }
      // Temas: el selector de la cabecera cambia la paleta, se recuerda al recargar y no rompe la CSP ni el ancho.
      await pagina.locator('[data-idioma="es"]').click();
      const boton = pagina.locator("#tema-boton");
      const menu = pagina.locator("#tema-menu");
      assert.equal(await pagina.locator("html").getAttribute("data-tema"), "espora");
      await boton.click();
      assert.equal(await menu.isVisible(), true);
      await pagina.keyboard.press("Escape");
      assert.equal(await menu.isVisible(), false, "Escape cierra el menú de temas");
      assert.equal(await pagina.evaluate(() => document.activeElement?.id), "tema-boton");
      const vistas = new Set();
      for (const tema of TEMAS) {
        await boton.click();
        await pagina.locator(`[data-tema-opcion="${tema}"]`).click();
        assert.equal(await menu.isVisible(), false);
        assert.equal(await pagina.locator("html").getAttribute("data-tema"), tema);
        assert.equal(await boton.getAttribute("aria-label"), `Tema: ${TEXTOS.es[`tema.${tema}`]}. Cambiar el tema`);
        const p = await paleta();
        vistas.add(p.fondo);
        assert.equal(p.esquema, ["reyes", "jersey"].includes(tema) ? "dark" : "light", `esquema de ${tema}`);
        const decoracion = await pagina.locator(".decoracion").evaluate((n) => getComputedStyle(n).display);
        assert.equal(decoracion, tema === "espora" ? "none" : "block", `decoración de ${tema}`);
        const grito = pagina.locator(".grito");
        assert.equal(await grito.isVisible(), tema !== "espora");
        if (tema !== "espora") assert.equal(await grito.textContent(), TEXTOS.es[`tema.grito.${tema}`]);
        assert.equal(await pagina.locator("[style], script:not([src])").count(), 0);
        const exceso = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(exceso <= 0, `Desbordamiento horizontal con ${tema}: ${exceso} px`);
        await pagina.screenshot({ path: `${SALIDA}/${movil ? "movil" : "escritorio"}-tema-${tema}.png`, animations: "disabled" });
      }
      assert.equal(vistas.size, TEMAS.length, "Cada tema tiene su propio papel");
      await boton.click();
      await pagina.locator('[data-tema-opcion="reyes"]').click();
      await pagina.reload({ waitUntil: "load" });
      await pagina.locator("main h1").waitFor();
      assert.equal(await pagina.locator("html").getAttribute("data-tema"), "reyes", "El tema se recuerda al recargar");
      assert.equal(await pagina.locator('[data-tema-opcion="reyes"]').getAttribute("aria-pressed"), "true");
      await pagina.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await pagina.locator(".decoracion i").first().evaluate((n) => getComputedStyle(n).animationName), "none");
      await pagina.emulateMedia({ reducedMotion: "no-preference" });
      await boton.click();
      await pagina.locator('[data-tema-opcion="espora"]').click();
      assert.deepEqual(await paleta(), dia, "Volver al tema de siempre recupera la paleta original");

      // Para quién es el sorteo: tres opciones; el ejemplo y la etiqueta del mensaje cambian con la elección.
      await pagina.goto(`${BASE}/#crear`, { waitUntil: "load" });
      await pagina.locator("main h1").waitFor();
      assert.equal(await pagina.locator('input[name="grupo"]').count(), 3);
      assert.equal(await pagina.locator('input[name="grupo"][value="familia"]').isChecked(), true);
      await pagina.getByLabel(TEXTOS.es["crear.mensaje.familia"]).waitFor();
      await pagina.locator('label[data-grupo="trabajo"]').click();
      await pagina.getByLabel(TEXTOS.es["crear.mensaje.trabajo"]).waitFor();
      assert.equal(await pagina.getByLabel(TEXTOS.es["crear.nombre"]).getAttribute("placeholder"), TEXTOS.es["crear.nombre_ejemplo.trabajo"]);
      await pagina.locator('[data-idioma="en"]').click();
      await pagina.getByLabel(TEXTOS.en["crear.mensaje.trabajo"]).waitFor();
      await pagina.locator('[data-idioma="es"]').click();
      await pagina.screenshot({ path: `${SALIDA}/${movil ? "movil" : "escritorio"}-crear-grupo.png`, fullPage: true, animations: "disabled" });

      assert.deepEqual(paisaje, [], "No se debe descargar el paisaje ni su simulador");
      assert.deepEqual(errores, []);
      assert.deepEqual(csp, []);
      console.log(`Regalo ${movil ? "movil" : "escritorio"}: paleta estable, ES/EN, ${TEMAS.length} temas, grupos, sin paisaje ni simulacion.`);
    } finally {
      await contexto.close();
    }
  }
} finally {
  await browser.close();
}
