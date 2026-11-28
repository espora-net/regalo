// Criptografía de Regalo, común al navegador y al Worker: solo WebCrypto y ES modules, nada propio de Node.
//
// Cada participante tiene un secreto S (32 bytes al azar) que vive en su enlace personal (#p=S) y en su dispositivo.
// De S salen, con HKDF-SHA256, el token de acceso (lo único que ve el servidor, y solo como hash) y la llave AES que
// guarda cifrada su clave privada ECDH P-256. El sorteo cifra a cada cual su asignación con ECIES contra su clave
// pública: el servidor no guarda las parejas en claro y quien organiza no puede abrir los sobres.

const subtle = globalThis.crypto.subtle;
const codifica = new TextEncoder();
const decodifica = new TextDecoder();

export const SAL = codifica.encode("regalo.espora.net");
export const CURVA = { name: "ECDH", namedCurve: "P-256" };
/** Tokens y secretos: 32 bytes en base64url sin relleno. */
export const RE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const RE_B64URL = /^[A-Za-z0-9_-]+$/;

export function aBase64url(datos) {
  const bytes = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
  let binario = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function deBase64url(texto) {
  if (typeof texto !== "string" || !/^[A-Za-z0-9_-]*$/.test(texto) || texto.length % 4 === 1) throw new TypeError("base64url no válido");
  const binario = atob(texto.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((texto.length + 3) % 4));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

export function aleatorios(n) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

/** Token o secreto nuevo: 32 bytes al azar en base64url (43 caracteres). */
export function nuevoToken() {
  return aBase64url(aleatorios(32));
}

/** Identificador público (no secreto) de eventos y participantes. */
export function nuevoId(bytes = 12) {
  return aBase64url(aleatorios(bytes));
}

export async function sha256Hex(texto) {
  const resumen = new Uint8Array(await subtle.digest("SHA-256", codifica.encode(texto)));
  let hex = "";
  for (const b of resumen) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/** Comparación en tiempo constante: compara los SHA-256, así ni la longitud ni el primer byte distinto se notan. */
export async function igualesSeguro(a, b) {
  const [ha, hb] = await Promise.all([
    subtle.digest("SHA-256", codifica.encode(String(a))),
    subtle.digest("SHA-256", codifica.encode(String(b))),
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diferencia = 0;
  for (let i = 0; i < x.length; i++) diferencia |= x[i] ^ y[i];
  return diferencia === 0;
}

async function hkdfBits(ikm, sal, info, bits = 256) {
  const base = await subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info: codifica.encode(info) }, base, bits));
}

async function hkdfAes(ikm, sal, info, usos) {
  const base = await subtle.importKey("raw", ikm, "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: sal, info: codifica.encode(info) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    usos,
  );
}

/** Token de acceso que el navegador manda en X-Regalo-Acceso: HKDF(S, sal, "acceso"). */
export async function derivaAcceso(secreto) {
  return aBase64url(await hkdfBits(deBase64url(secreto), SAL, "acceso"));
}

/** Llave AES-GCM-256 que guarda la clave privada: HKDF(S, sal, "llave"). */
export function derivaLlave(secreto) {
  return hkdfAes(deBase64url(secreto), SAL, "llave", ["encrypt", "decrypt"]);
}

/**
 * Todo lo que necesita el alta de una persona: secreto nuevo (o el dado), token de acceso, clave pública ECDH (raw,
 * base64url) y clave privada PKCS8 cifrada con la llave derivada de S. El secreto no sale nunca hacia el servidor.
 */
export async function preparaParticipante(secreto = nuevoToken()) {
  const par = await subtle.generateKey(CURVA, true, ["deriveBits"]);
  const publica = await subtle.exportKey("raw", par.publicKey);
  const pkcs8 = await subtle.exportKey("pkcs8", par.privateKey);
  const iv = aleatorios(12);
  const cifrada = await subtle.encrypt({ name: "AES-GCM", iv }, await derivaLlave(secreto), pkcs8);
  return {
    secreto,
    acceso: await derivaAcceso(secreto),
    clave_publica: aBase64url(publica),
    clave_privada_cifrada: aBase64url(cifrada),
    clave_iv: aBase64url(iv),
  };
}

/** Descifra la clave privada con el secreto del enlace. Falla si el secreto no es el bueno. */
export async function abrePrivada(secreto, claveCifrada, iv) {
  const pkcs8 = await subtle.decrypt({ name: "AES-GCM", iv: deBase64url(iv) }, await derivaLlave(secreto), deBase64url(claveCifrada));
  return subtle.importKey("pkcs8", pkcs8, CURVA, false, ["deriveBits"]);
}

/** Importa una clave pública P-256 en formato raw (65 bytes, sin comprimir). Lanza si no es un punto válido. */
export async function importaPublica(claveB64) {
  const bytes = deBase64url(claveB64);
  if (bytes.length !== 65 || bytes[0] !== 4) throw new TypeError("clave pública no válida");
  return subtle.importKey("raw", bytes, CURVA, true, []);
}

const infoAsignacion = (eventoId, donanteId) => `regalo-asignacion-v1|${eventoId}|${donanteId}`;
const aadAsignacion = (eventoId, donanteId) => codifica.encode(`${eventoId}|${donanteId}`);

/**
 * ECIES: ECDH efímero P-256 → HKDF-SHA256 (sal = clave pública efímera en raw, info con evento y donante) → AES-GCM-256
 * con AAD "evento|donante". Devuelve el sobre {v, epk, iv, ct}.
 */
export async function cifraAsignacion(clavePublica, eventoId, donanteId, datos) {
  const destino = typeof clavePublica === "string" ? await importaPublica(clavePublica) : clavePublica;
  const efimera = await subtle.generateKey(CURVA, true, ["deriveBits"]);
  const epk = new Uint8Array(await subtle.exportKey("raw", efimera.publicKey));
  const compartido = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: destino }, efimera.privateKey, 256));
  const llave = await hkdfAes(compartido, epk, infoAsignacion(eventoId, donanteId), ["encrypt"]);
  const iv = aleatorios(12);
  const ct = await subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aadAsignacion(eventoId, donanteId) },
    llave,
    codifica.encode(JSON.stringify(datos)),
  );
  return { v: 1, epk: aBase64url(epk), iv: aBase64url(iv), ct: aBase64url(ct) };
}

/** Abre un sobre con la clave privada de quien regala. Lanza si el sobre no es suyo o está alterado. */
export async function abreAsignacion(privada, eventoId, donanteId, sobre) {
  if (!sobre || sobre.v !== 1) throw new TypeError("sobre no reconocido");
  const epkBytes = deBase64url(sobre.epk);
  const epk = await subtle.importKey("raw", epkBytes, CURVA, false, []);
  const compartido = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: epk }, privada, 256));
  const llave = await hkdfAes(compartido, epkBytes, infoAsignacion(eventoId, donanteId), ["decrypt"]);
  const claro = await subtle.decrypt(
    { name: "AES-GCM", iv: deBase64url(sobre.iv), additionalData: aadAsignacion(eventoId, donanteId) },
    llave,
    deBase64url(sobre.ct),
  );
  return JSON.parse(decodifica.decode(claro));
}

/**
 * Guarda un texto cifrado con una llave derivada de un token (HKDF(token, sal, info)). El servidor lo usa para
 * conservar el enlace de invitación de forma que solo se pueda leer cuando quien organiza presenta su token.
 */
export async function cifraConToken(token, info, texto) {
  const iv = aleatorios(12);
  const llave = await hkdfAes(deBase64url(token), SAL, info, ["encrypt"]);
  const ct = await subtle.encrypt({ name: "AES-GCM", iv }, llave, codifica.encode(texto));
  return JSON.stringify({ iv: aBase64url(iv), ct: aBase64url(ct) });
}

export async function descifraConToken(token, info, guardado) {
  const { iv, ct } = JSON.parse(guardado);
  const llave = await hkdfAes(deBase64url(token), SAL, info, ["decrypt"]);
  return decodifica.decode(await subtle.decrypt({ name: "AES-GCM", iv: deBase64url(iv) }, llave, deBase64url(ct)));
}
