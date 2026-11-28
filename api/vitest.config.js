import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Pruebas de integración dentro de workerd (el runtime de Cloudflare) con una D1 local de verdad.
export default defineConfig(async () => {
  const migraciones = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migraciones,
            // Valores de prueba, no secretos reales.
            CLAVE_CREADOR: "clave-de-prueba-integracion",
            ORIGENES: "https://regalo.espora.net,https://espora-net.github.io",
          },
        },
      }),
    ],
    server: { fs: { allow: [path.join(import.meta.dirname, "..")] } },
    test: {
      include: ["test/integracion/**/*.test.js"],
      setupFiles: ["./test/integracion/migraciones.js"],
      testTimeout: 60_000,
    },
  };
});
