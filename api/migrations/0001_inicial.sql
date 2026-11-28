-- Regalo · esquema inicial de D1.
-- Los tokens (organizador, invitación, acceso de cada participante) solo se guardan como SHA-256 en hexadecimal.
-- Las asignaciones del sorteo solo existen cifradas (columna participantes.sobre), una por persona y con su clave pública.

CREATE TABLE eventos (
  id                  TEXT PRIMARY KEY,
  nombre              TEXT NOT NULL,
  fecha               TEXT,                      -- AAAA-MM-DD o NULL
  presupuesto         TEXT,
  mensaje             TEXT,
  organizador_hash    TEXT NOT NULL UNIQUE,
  invitacion_hash     TEXT NOT NULL UNIQUE,
  invitacion_cifrada  TEXT NOT NULL,             -- enlace de invitación cifrado con una llave derivada del token de quien organiza
  inscripcion_abierta INTEGER NOT NULL DEFAULT 1 CHECK (inscripcion_abierta IN (0, 1)),
  estado              TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'sorteado')),
  sorteo              INTEGER NOT NULL DEFAULT 0, -- cuántos sorteos se han hecho (va dentro de cada sobre)
  version             INTEGER NOT NULL DEFAULT 0, -- sube con cada cambio de personas, claves o exclusiones
  sorteado_en         TEXT,
  creado              TEXT NOT NULL,
  actualizado         TEXT NOT NULL,
  caduca              TEXT NOT NULL              -- fecha + 60 días, o creación + 180 días si no hay fecha
);

CREATE INDEX eventos_caduca ON eventos (caduca);

CREATE TABLE participantes (
  id                    TEXT PRIMARY KEY,
  evento_id             TEXT NOT NULL REFERENCES eventos (id) ON DELETE CASCADE,
  nombre                TEXT NOT NULL,
  nombre_clave          TEXT NOT NULL,           -- nombre sin tildes ni mayúsculas, para no repetir
  ideas                 TEXT NOT NULL DEFAULT '[]',
  acceso_hash           TEXT NOT NULL UNIQUE,
  clave_publica         TEXT NOT NULL,           -- ECDH P-256 raw, base64url
  clave_privada_cifrada TEXT NOT NULL,           -- PKCS8 cifrado con AES-GCM y la llave derivada del enlace personal
  clave_iv              TEXT NOT NULL,
  sobre                 TEXT,                    -- asignación cifrada (ECIES) o NULL si no hay sorteo vigente
  visto                 INTEGER NOT NULL DEFAULT 0 CHECK (visto IN (0, 1)),
  origen                TEXT NOT NULL DEFAULT 'invitacion' CHECK (origen IN ('invitacion', 'organizador')),
  creado                TEXT NOT NULL,
  UNIQUE (evento_id, nombre_clave)
);

CREATE INDEX participantes_evento ON participantes (evento_id);

CREATE TABLE exclusiones (
  evento_id TEXT NOT NULL REFERENCES eventos (id) ON DELETE CASCADE,
  a         TEXT NOT NULL REFERENCES participantes (id) ON DELETE CASCADE,
  b         TEXT NOT NULL REFERENCES participantes (id) ON DELETE CASCADE,
  PRIMARY KEY (evento_id, a, b),
  CHECK (a < b)
);
