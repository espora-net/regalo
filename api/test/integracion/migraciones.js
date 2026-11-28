import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Puede ejecutarse más de una vez: applyD1Migrations solo aplica las migraciones que falten.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
