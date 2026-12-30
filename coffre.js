"use strict";
// Chiffrement. Une clé AES-256 tirée au hasard protège tout. Elle est elle-même enfermée deux fois :
// avec le code choisi, et avec la clé de secours. Aucun des deux n'est enregistré.
const Coffre = (() => {
  const TOURS = 600000, enc = new TextEncoder(), alea = n => crypto.getRandomValues(new Uint8Array(n));
  let cle = null, boite = null;
  const derive = async (secret, sel, tours) => crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations: tours }, await crypto.subtle.importKey("raw", enc.encode(secret.normalize("NFC")), "PBKDF2", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const enfermer = async (brut, secret) => { const sel = alea(16), iv = alea(12); return { sel, iv, tours: TOURS, d: new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await derive(secret, sel, TOURS), brut)) }; };
  const sortir = async (b, secret) => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.iv }, await derive(secret, b.sel, b.tours), b.d));
  const importer = brut => crypto.subtle.importKey("raw", brut, "AES-GCM", false, ["encrypt", "decrypt"]);
  const LET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans I, O, 0, 1 : 32 signes
  const nouvelleSecours = () => [...alea(24)].map(x => LET[x & 31]).join("").replace(/(.{4})(?=.)/g, "$1-");
  const netSecours = s => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return {
    get boite() { return boite; }, set boite(b) { boite = b; }, get ouvert() { return !!cle; },
    async creer(code) { const brut = alea(32), s = nouvelleSecours(); boite = { v: 1, code: await enfermer(brut, code), secours: await enfermer(brut, netSecours(s)) }; cle = await importer(brut); return s; },
    // Renvoie la clé d'une boîte si le secret est bon, sinon null.
    async essayer(b, secret, parSecours) { try { return await importer(await sortir(parSecours ? b.secours : b.code, parSecours ? netSecours(secret) : secret)); } catch { return null; } },
    async ouvrir(secret, parSecours) { const k = await this.essayer(boite, secret, parSecours); if (k) cle = k; return !!k; },
    async changer(ancien, parSecours, code) { const brut = await sortir(parSecours ? boite.secours : boite.code, parSecours ? netSecours(ancien) : ancien); return { ...boite, code: await enfermer(brut, code) }; },
    async fermer(d, k = cle) { const iv = alea(12); return { iv, d: new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, d)) }; },
    async lire(o, k = cle) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: o.iv }, k, o.d); }
  };
})();
