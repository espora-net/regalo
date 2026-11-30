import assert from "node:assert/strict";
import { hkdfSync, createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  RE_TOKEN,
  aBase64url,
  abreAsignacion,
  abrePrivada,
  cifraAsignacion,
  cifraConToken,
  deBase64url,
  derivaAcceso,
  descifraConToken,
  igualesSeguro,
  importaPublica,
  nuevoToken,
  preparaParticipante,
  sha256Hex,
} from "../../../web/js/cripto.js";

describe("base64url", () => {
  it("va y vuelve con cualquier longitud", () => {
    for (let n = 0; n < 70; n++) {
      const bytes = crypto.getRandomValues(new Uint8Array(n));
      const texto = aBase64url(bytes);
      assert.match(texto, /^[A-Za-z0-9_-]*$/);
      assert.deepEqual(deBase64url(texto), bytes);
      assert.equal(texto, Buffer.from(bytes).toString("base64url"));
    }
  });

  it("rechaza lo que no es base64url", () => {
    assert.throws(() => deBase64url("abc+"), TypeError);
    assert.throws(() => deBase64url("a"), TypeError);
    assert.throws(() => deBase64url(42), TypeError);
  });
});

describe("tokens y derivaciones", () => {
  it("nuevoToken: 32 bytes en base64url", () => {
    const token = nuevoToken();
    assert.match(token, RE_TOKEN);
    assert.equal(deBase64url(token).length, 32);
    assert.notEqual(token, nuevoToken());
  });

  it("el token de acceso es HKDF-SHA256(S, «regalo.espora.net», «acceso»)", async () => {
    const secreto = nuevoToken();
    const esperado = Buffer.from(hkdfSync("sha256", deBase64url(secreto), "regalo.espora.net", "acceso", 32)).toString("base64url");
    assert.equal(await derivaAcceso(secreto), esperado);
    assert.equal(await derivaAcceso(secreto), esperado, "determinista");
    assert.notEqual(await derivaAcceso(nuevoToken()), esperado);
  });

  it("sha256Hex coincide con node:crypto", async () => {
    const texto = "regalo ñ 🎁";
    assert.equal(await sha256Hex(texto), createHash("sha256").update(texto).digest("hex"));
  });

  it("igualesSeguro compara bien", async () => {
    assert.equal(await igualesSeguro("clave", "clave"), true);
    assert.equal(await igualesSeguro("clave", "clavE"), false);
    assert.equal(await igualesSeguro("clave", ""), false);
    assert.equal(await igualesSeguro("", ""), true);
  });
});

describe("clave privada envuelta", () => {
  it("se abre con el secreto bueno y con ningún otro", async () => {
    const p = await preparaParticipante();
    assert.match(p.secreto, RE_TOKEN);
    assert.equal(p.acceso, await derivaAcceso(p.secreto));
    assert.equal(deBase64url(p.clave_iv).length, 12);
    const publica = deBase64url(p.clave_publica);
    assert.equal(publica.length, 65);
    assert.equal(publica[0], 4);

    const privada = await abrePrivada(p.secreto, p.clave_privada_cifrada, p.clave_iv);
    assert.equal(privada.type, "private");
    await assert.rejects(() => abrePrivada(nuevoToken(), p.clave_privada_cifrada, p.clave_iv));
  });

  it("acepta un secreto dado (enlace nuevo con el mismo formato)", async () => {
    const secreto = nuevoToken();
    const p = await preparaParticipante(secreto);
    assert.equal(p.secreto, secreto);
  });
});

describe("sobres del sorteo (ECIES)", () => {
  it("ida y vuelta con la clave privada de quien regala", async () => {
    const p = await preparaParticipante();
    const sobre = await cifraAsignacion(p.clave_publica, "evento1", "donante1", { receptor: "receptor-secreto-1", sorteo: 3 });
    assert.deepEqual(Object.keys(sobre).sort(), ["ct", "epk", "iv", "v"]);
    assert.equal(sobre.v, 1);
    assert.ok(!JSON.stringify(sobre).includes("receptor-secreto-1"));
    const privada = await abrePrivada(p.secreto, p.clave_privada_cifrada, p.clave_iv);
    assert.deepEqual(await abreAsignacion(privada, "evento1", "donante1", sobre), { receptor: "receptor-secreto-1", sorteo: 3 });
  });

  it("no se abre con otro evento, otro donante, otra clave o si se toca", async () => {
    const p = await preparaParticipante();
    const otro = await preparaParticipante();
    const sobre = await cifraAsignacion(p.clave_publica, "e", "d", { receptor: "r", sorteo: 1 });
    const privada = await abrePrivada(p.secreto, p.clave_privada_cifrada, p.clave_iv);
    const ajena = await abrePrivada(otro.secreto, otro.clave_privada_cifrada, otro.clave_iv);
    await assert.rejects(() => abreAsignacion(privada, "otro", "d", sobre));
    await assert.rejects(() => abreAsignacion(privada, "e", "otra", sobre));
    await assert.rejects(() => abreAsignacion(ajena, "e", "d", sobre));
    const ct = deBase64url(sobre.ct);
    ct[0] ^= 1;
    await assert.rejects(() => abreAsignacion(privada, "e", "d", { ...sobre, ct: aBase64url(ct) }));
    await assert.rejects(() => abreAsignacion(privada, "e", "d", { ...sobre, v: 2 }), TypeError);
  });

  it("cada sobre usa una clave efímera distinta", async () => {
    const p = await preparaParticipante();
    const a = await cifraAsignacion(p.clave_publica, "e", "d", { receptor: "r", sorteo: 1 });
    const b = await cifraAsignacion(p.clave_publica, "e", "d", { receptor: "r", sorteo: 1 });
    assert.notEqual(a.epk, b.epk);
    assert.notEqual(a.ct, b.ct);
  });

  it("importaPublica rechaza claves que no son puntos P-256", async () => {
    await assert.rejects(() => importaPublica(aBase64url(new Uint8Array(65).fill(4))));
    await assert.rejects(() => importaPublica(aBase64url(new Uint8Array(33))), TypeError);
    await assert.rejects(() => importaPublica("no+vale"), TypeError);
  });
});

describe("cifrado con token (enlace de invitación guardado)", () => {
  it("solo se lee con el token de quien organiza", async () => {
    const organizador = nuevoToken();
    const guardado = await cifraConToken(organizador, "regalo-invitacion-v1", "secreto-de-invitacion");
    assert.ok(!guardado.includes("secreto-de-invitacion"));
    assert.equal(await descifraConToken(organizador, "regalo-invitacion-v1", guardado), "secreto-de-invitacion");
    await assert.rejects(() => descifraConToken(nuevoToken(), "regalo-invitacion-v1", guardado));
    await assert.rejects(() => descifraConToken(organizador, "otra-cosa", guardado));
  });
});
