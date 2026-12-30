"use strict";
// Données : base IndexedDB « mes-classeurs ». Tout est chiffré par coffre.js : la fiche (magasin « etat ») et chaque fichier.
const $ = i => document.getElementById(i);
const COUL = ["#1F4E9E", "#C2352B", "#2B2B2E", "#D9730D", "#6B3FA0", "#0F7C86"];
const TEINTES = ["#F7A8B8", "#FFD166", "#A8DDB5", "#9CCBF0", "#FFB37A", "#D3B8F0"];
const NOMS = ["Identité", "Famille", "Banque", "Impôts", "Assurances", "Santé", "Logement", "Véhicules", "Travail et retraite", "Notaire", "Factures et garanties", "Divers"];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, "0");
const auj = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const jour = s => s ? s.split("-").reverse().join("/") : "";
const plat = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const taille = n => n > 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + " Mo" : Math.ceil(n / 1e3) + " Ko";
function h(t, p = {}, ...k) {
  const e = document.createElement(t);
  for (const [a, v] of Object.entries(p)) if (a === "style") e.style.cssText = v; else if (a in e && a !== "list") e[a] = v; else e.setAttribute(a, v);
  e.append(...k.filter(x => x != null)); return e;
}

/* ---------- base ---------- */
let base, S;
const nouveau = () => ({ v: 1, classeurs: [{ id: uid(), nom: "Mes papiers", c: COUL[0], onglets: NOMS.map(n => ({ id: uid(), nom: n })) }], docs: [], sauve: null });
const ouvrir = () => new Promise((ok, ko) => {
  const r = indexedDB.open("mes-classeurs", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("etat"); r.result.createObjectStore("fichiers"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); r.onblocked = () => ko(Error("base bloquée"));
});
// Chiffre d'abord, puis écrit la fiche et les fichiers dans la même transaction : tout passe, ou rien ne change.
async function ecrire(plus = [], moins = [], boite) {
  const e = await Coffre.fermer(new TextEncoder().encode(JSON.stringify(S))), l = []; for (const [id, f] of plus) l.push([id, { ...await Coffre.fermer(f.d), t: f.t }]);
  await new Promise((ok, ko) => {
    const t = base.transaction(["etat", "fichiers"], "readwrite");
    t.objectStore("etat").put(e, "s"); if (boite) t.objectStore("etat").put(boite, "boite");
    for (const [id, f] of l) t.objectStore("fichiers").put(f, id);
    for (const id of moins) t.objectStore("fichiers").delete(id);
    t.oncomplete = ok; t.onerror = t.onabort = () => ko(t.error || Error("écriture refusée"));
  });
}
const lire = (m, id) => new Promise((ok, ko) => { const r = base.transaction(m).objectStore(m).get(id); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const fichier = async id => { const f = await lire("fichiers", id); return f && { d: await Coffre.lire(f), t: f.t }; };
let file = Promise.resolve();
const garder = (...a) => file = file.then(() => garder1(...a));
async function garder1(change, plus, moins) {
  const avant = structuredClone(S);
  try { change(); await ecrire(plus, moins); return true; }
  catch (e) { S = avant; dire(e.name === "QuotaExceededError" ? "Plus assez de place sur l’appareil. Rien n’a été ajouté." : "Enregistrement impossible : " + e.message); return false; }
}

/* ---------- messages et fenêtres ---------- */
let minuteur;
function dire(t, action, faire) {
  const b = $("toast"); b.replaceChildren(h("span", {}, t)); if (action) b.append(h("button", { onclick: () => { b.hidePopover(); faire(); } }, action));
  if (b.matches(":popover-open")) b.hidePopover(); b.showPopover(); clearTimeout(minuteur); minuteur = setTimeout(() => b.matches(":popover-open") && b.hidePopover(), action ? 8000 : 5000);
}
const dlg = $("dlg");
function fenetre(...k) { dlg.replaceChildren(...k); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const fermer = () => dlg.open && dlg.close();
const demander = (titre, texte, bouton) => new Promise(ok => {
  let r = false; dlg.addEventListener("close", () => ok(r), { once: true });
  fenetre(h("div", { className: "dl" }, h("h2", {}, titre), h("p", { style: "margin:0" }, texte), h("div", { className: "end" }, h("button", { onclick: fermer }, "Annuler"), h("button", { className: "p", onclick: () => { r = true; fermer(); } }, bouton))));
});
const champ = (nom, e) => h("label", {}, nom, e);

/* ---------- rendu des pages ---------- */
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.js", document.baseURI).href;
let pdfVu = {};
async function pdfDe(id) {
  if (pdfVu.id === id) return pdfVu.p;
  if (pdfVu.p) pdfVu.p.then(d => d.destroy(), () => {});
  pdfVu = { id, p: fichier(id).then(f => pdfjsLib.getDocument({ data: new Uint8Array(f.d), isEvalSupported: false }).promise) };
  return pdfVu.p;
}
async function image(id) { const f = await fichier(id); if (!f) throw Error("fichier absent"); return createImageBitmap(new Blob([f.d], { type: f.t }), { imageOrientation: "from-image" }); }
async function dessiner(doc, i, L, H) { // tient dans L x H pixels
  const rot = (doc.rot && doc.rot[i]) || 0, c = document.createElement("canvas"), x = c.getContext("2d");
  if (doc.pdf) {
    const p = await (await pdfDe(doc.fichiers[0])).getPage(i + 1), r = (p.rotate + rot) % 360, v = p.getViewport({ scale: 1, rotation: r }), v2 = p.getViewport({ scale: Math.min(L / v.width, H / v.height), rotation: r });
    c.width = v2.width; c.height = v2.height; await p.render({ canvasContext: x, viewport: v2 }).promise;
  } else {
    const m = await image(doc.fichiers[i]), t = rot % 180 !== 0, w = t ? m.height : m.width, k = t ? m.width : m.height, e = Math.min(L / w, H / k);
    c.width = Math.max(1, w * e); c.height = Math.max(1, k * e); x.imageSmoothingQuality = "high";
    x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180); x.drawImage(m, -m.width * e / 2, -m.height * e / 2, m.width * e, m.height * e); m.close();
  }
  return c;
}

/* ---------- étagère ---------- */
const sousDe = o => (o && o.sous) || []; // sous-catégories d'un intercalaire : [{ id, nom }]
const sousVal = (o, d) => sousDe(o).some(x => x.id === d.s) ? d.s : "";
const vivants = () => S.docs.filter(d => !d.jete);
const lieu = d => { const c = S.classeurs.find(c => c.id === d.c), i = c ? c.onglets.findIndex(o => o.id === d.o) : -1; const s = c && sousDe(c.onglets[i]).find(x => x.id === d.s); return c ? `${c.nom}, ${i + 1}. ${c.onglets[i]?.nom || ""}${s ? " › " + s.nom : ""}` : ""; };
const ligne = (d, droite, cl) => h("button", { className: "hit", onclick: () => allerA(d) }, h("span", {}, d.titre, h("small", {}, lieu(d))), droite ? h("em", { className: cl || "" }, droite) : null);
function etagere() {
  $("spines").replaceChildren(...S.classeurs.map(c => { const n = vivants().filter(d => d.c === c.id).length; return h("button", { className: "spine", style: "--c:" + c.c, onclick: () => { location.hash = "c-" + c.id; }, "aria-label": `Ouvrir ${c.nom}, ${n} documents` }, h("i", {}, c.nom), h("b"), h("small", {}, n + " doc.")); }),
    h("button", { className: "spine new", onclick: () => reglerClasseur() }, "Nouveau classeur"));
  const lim = new Date(); lim.setDate(lim.getDate() + 90);
  const ex = vivants().filter(d => d.exp && d.exp <= auj(lim)).sort((a, b) => a.exp < b.exp ? -1 : 1);
  $("soon").hidden = !ex.length; $("save").style.marginTop = ex.length ? "16px" : "44px";
  $("soon").lastElementChild.replaceChildren(...ex.map(d => ligne(d, (d.exp < auj() ? "Expiré le " : "Expire le ") + jour(d.exp), d.exp < auj() ? "late" : "")));
  const n = S.docs.length, neufs = S.docs.filter(d => !S.sauve || d.maj > S.sauve).length, o = S.docs.reduce((a, d) => a + d.poids, 0);
  $("saveTxt").textContent = !n ? "Rien à sauvegarder pour le moment." : `${vivants().length} documents, ${taille(o)}. ` + (!S.sauve ? "Aucune sauvegarde faite." : neufs ? `${neufs} modifiés depuis la sauvegarde du ${jour(auj(new Date(S.sauve)))}.` : `Tout est sauvegardé (${jour(auj(new Date(S.sauve)))}).`);
  $("bSave").disabled = !n; const j = S.docs.filter(d => d.jete).length; $("bTrash").textContent = `Corbeille (${j})`; $("bTrash").disabled = !j;
}
$("q").oninput = () => {
  const m = plat($("q").value).split(/\s+/).filter(Boolean), r = m.length ? vivants().filter(d => { const t = plat([d.titre, d.note, d.ref, lieu(d), jour(d.date)].join(" ")); return m.every(x => t.includes(x)); }) : [];
  $("hits").hidden = !m.length; $("hits").replaceChildren(...(r.length ? r.slice(0, 50).map(d => ligne(d, jour(d.date))) : ["Aucun papier trouvé."]));
};

/* ---------- classeur ouvert ---------- */
let C = null, suite = [], pos = 0, occupe = false, cible = null;
const docsDe = o => vivants().filter(d => d.c === C.id && d.o === o.id).sort((a, b) => (b.date || "") < (a.date || "") ? -1 : (b.date || "") > (a.date || "") ? 1 : a.cree < b.cree ? -1 : 1);
const teinte = i => TEINTES[i % TEINTES.length];
function compter() {
  suite = [{ t: "index" }];
  C.onglets.forEach((o, i) => { suite.push({ t: "onglet", o, i }); 
    const pages = (l, s) => l.forEach(d => { for (let p = 0; p < d.pages; p++) suite.push({ t: "page", o, i, s, d, p }); }), l = docsDe(o);
    pages(l.filter(d => !sousVal(o, d))); sousDe(o).forEach(s => { suite.push({ t: "sous", o, i, s }); pages(l.filter(d => d.s === s.id), s); }); });
}
function feuille(f) {
  const s = h("div", { className: "sheet" }); s.style.setProperty("--bh", $("book").clientHeight + "px");
  if (f.t === "index") s.append(h("h3", {}, "Sommaire"), h("div", { className: "scr" }, ...C.onglets.map((o, i) => { const n = docsDe(o).length; return h("button", { className: "ix", style: "--t:" + teinte(i), onclick: () => versOnglet(i) }, h("b", {}, i + 1), h("span", {}, o.nom), h("small", {}, n ? String(n) : "vide")); })));
  else if (f.t === "onglet" || f.t === "sous") {
    s.style.background = teinte(f.i); const tous = docsDe(f.o), l = tous.filter(d => sousVal(f.o, d) === (f.s ? f.s.id : ""));
    const papier = d => h("button", { className: "ix", style: "border-color:#0003", onclick: () => tourner(suite.findIndex(x => x.d === d)) }, h("span", {}, d.titre, h("br"), h("small", { style: "color:#2F333A" }, [jour(d.date), d.pages > 1 ? d.pages + " pages" : ""].filter(Boolean).join(" · "))));
    const sous = f.s ? [] : sousDe(f.o).map(x => { const n = tous.filter(d => d.s === x.id).length; return h("button", { className: "sc", onclick: () => tourner(suite.findIndex(y => y.t === "sous" && y.s.id === x.id)) }, h("span", {}, x.nom), h("small", {}, n ? String(n) : "vide")); });
    if (f.s) s.append(h("button", { className: "l", style: "align-self:start;min-height:36px;padding:0", onclick: () => versOnglet(f.i) }, `‹ ${f.i + 1}. ${f.o.nom}`));
    s.append(h("h3", {}, f.s ? f.s.nom : `${f.i + 1}. ${f.o.nom}`), h("div", { className: "scr" }, ...sous, ...l.map(papier), ...(l.length || sous.length ? [] : [h("p", {}, "Rien ici pour le moment.")])),
      h("div", { className: "bas" }, h("button", { className: "p", onclick: () => choisir(f.o.id, null, f.s && f.s.id) }, "Ranger un papier ici"), f.s ? h("button", { onclick: () => reglerSous(f.o, f.s) }, "Renommer ou supprimer") : h("button", { onclick: () => nouvelleSous(f.o) }, "+ Sous-catégorie")));
  } else {
    const z = h("button", { className: "pg", onclick: agrandir, "aria-label": "Agrandir " + f.d.titre }, "Ouverture…"); s.append(z);
    const k = Math.min(devicePixelRatio || 1, 2.5), B = $("book");
    dessiner(f.d, f.p, (B.clientWidth - 44) * k, (B.clientHeight - 24) * k).then(c => { c.style.width = c.width / k + "px"; z.replaceChildren(c); }, e => z.replaceChildren("Page illisible : " + e.message));
  }
  return s;
}
function legende() {
  const f = suite[pos];
  $("cap").replaceChildren(h("b", {}, f.t === "index" ? C.nom : f.t === "onglet" ? f.o.nom : f.t === "sous" ? `${f.o.nom} › ${f.s.nom}` : f.d.titre), h("small", {}, f.t === "page" ? [f.d.pages > 1 ? `Page ${f.p + 1} sur ${f.d.pages}` : "", f.d.exp ? "Expire le " + jour(f.d.exp) : jour(f.d.date)].filter(Boolean).join(" · ") : `Feuille ${pos + 1} sur ${suite.length}`));
  $("acts").hidden = f.t !== "page"; $("bPrev").disabled = pos === 0; $("bNext").disabled = pos === suite.length - 1;
  $("tabs").replaceChildren(...C.onglets.map((o, i) => h("button", { className: f.i === i ? "on" : "", style: "--t:" + teinte(i), onclick: () => versOnglet(i), "aria-label": `Intercalaire ${i + 1}, ${o.nom}`, title: o.nom }, i + 1)));
}
const poser = () => { document.querySelectorAll("#book .sheet").forEach(e => e.remove()); $("book").querySelector(".ring").before(feuille(suite[pos])); legende(); };
function tourner(n) {
  if (occupe || n < 0 || n >= suite.length || n === pos) return;
  const av = n > pos, vieux = $("book").querySelector(".sheet"), neuf = feuille(suite[n]); pos = n; legende();
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) { vieux.replaceWith(neuf); return; }
  occupe = true; if (av) { vieux.before(neuf); vieux.classList.add("out"); } else { vieux.after(neuf); neuf.classList.add("in"); }
  setTimeout(() => { vieux.remove(); neuf.classList.remove("in"); occupe = false; }, 510);
}
const versOnglet = i => tourner(suite.findIndex(f => f.t === "onglet" && f.i === i));
function rafraichir(d, p = 0) { if (!C) { etagere(); return; } C = S.classeurs.find(c => c.id === C.id); if (!C) { location.hash = ""; return; } const f = suite[pos]; compter(); let n = d ? suite.findIndex(x => x.d && x.d.id === d.id && x.p === p) : -1; if (n < 0 && f && f.s) n = suite.findIndex(x => x.t === "sous" && x.s.id === f.s.id); if (n < 0 && f && f.o) n = suite.findIndex(x => x.t === "onglet" && x.o.id === f.o.id); pos = Math.max(0, n < 0 ? Math.min(pos, suite.length - 1) : n); $("bName").textContent = C.nom; $("binder").style.setProperty("--c", C.c); poser(); }
function route() {
  if (!S) return; // verrouillé
  const id = (location.hash.match(/^#c-(.+)/) || [])[1]; C = S.classeurs.find(c => c.id === id) || null; $("zoom").hidden = true; fermer();
  $("shelf").hidden = !!C; $("binder").hidden = !C; if (!C) { etagere(); return; }
  pos = 0; suite = []; const d = cible; cible = null; rafraichir(d);
}
function allerA(d) { if (C && C.id === d.c) rafraichir(d); else { cible = d; location.hash = "c-" + d.c; } }
addEventListener("hashchange", route);
$("bBack").onclick = () => { location.hash = ""; };
$("bPrev").onclick = () => tourner(pos - 1); $("bNext").onclick = () => tourner(pos + 1);
addEventListener("keydown", e => { if (!C || dlg.open || !$("zoom").hidden) return; if (e.key === "ArrowRight") tourner(pos + 1); if (e.key === "ArrowLeft") tourner(pos - 1); });
let dx = null, glisse = false;
$("stage").addEventListener("pointerdown", e => { dx = [e.clientX, e.clientY]; glisse = false; });
$("stage").addEventListener("pointerup", e => { if (!dx) return; const x = e.clientX - dx[0], y = e.clientY - dx[1]; dx = null; if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5) { glisse = true; setTimeout(() => glisse = false, 60); tourner(pos + (x < 0 ? 1 : -1)); } });
$("stage").addEventListener("pointercancel", () => dx = null);
$("stage").addEventListener("click", e => { if (glisse) { e.stopPropagation(); e.preventDefault(); } }, true);
let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => C && !occupe && poser(), 200); });

/* ---------- agrandir ---------- */
let ech = 1, pince = null; const Z = $("zoom").firstElementChild;
async function agrandir() {
  if (glisse) return; const f = suite[pos]; if (f.t !== "page") return; ech = 1; Z.replaceChildren("Ouverture…"); Z.style.color = "#fff"; $("zoom").hidden = false;
  try { const c = await dessiner(f.d, f.p, 2400, 2400); Z.replaceChildren(c); zoomer(1); } catch (e) { Z.replaceChildren("Page illisible : " + e.message); }
}
function zoomer(n) { const c = Z.querySelector("canvas"); if (!c) return; const a = ech, rx = (Z.scrollLeft + Z.clientWidth / 2) / Z.scrollWidth, ry = (Z.scrollTop + Z.clientHeight / 2) / Z.scrollHeight; ech = Math.min(6, Math.max(1, n)); c.style.width = Math.min(Z.clientWidth, Z.clientHeight * c.width / c.height) * ech + "px"; if (a !== ech) { Z.scrollLeft = rx * Z.scrollWidth - Z.clientWidth / 2; Z.scrollTop = ry * Z.scrollHeight - Z.clientHeight / 2; } }
$("zoom").addEventListener("click", e => { const z = e.target.dataset.z; if (z === "0") { $("zoom").hidden = true; Z.replaceChildren(); } else if (z) zoomer(ech * (z > 0 ? 1.5 : 1 / 1.5)); });
const ecart = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
Z.addEventListener("touchstart", e => { if (e.touches.length === 2) pince = [ecart(e.touches), ech]; }, { passive: true });
Z.addEventListener("touchmove", e => { if (pince && e.touches.length === 2) { e.preventDefault(); zoomer(pince[1] * ecart(e.touches) / pince[0]); } }, { passive: false });
Z.addEventListener("touchend", () => pince = null);

/* ---------- sous-catégories ---------- */
const trouver = o => S.classeurs.flatMap(c => c.onglets).find(x => x.id === o.id);
function nouvelleSous(o) {
  fenetre(h("form", { onsubmit: async e => {
    e.preventDefault(); const deja = new Set(sousDe(trouver(o)).map(x => plat(x.nom))), n = $("sN").value.split(/[,;\n]/).map(x => x.trim().slice(0, 40)).filter(x => x && !deja.has(plat(x)) && deja.add(plat(x))).map(nom => ({ id: uid(), nom }));
    if (!n.length) { dire("Cette sous-catégorie existe déjà."); return; }
    if (await garder(() => { const x = trouver(o); x.sous = [...sousDe(x), ...n]; })) { fermer(); rafraichir(); dire(n.length > 1 ? n.length + " sous-catégories créées." : "Sous-catégorie créée."); }
  } }, h("h2", {}, "Sous-catégories de " + o.nom), champ("Nom", h("input", { id: "sN", required: true, maxLength: 300, autocomplete: "off" })), h("p", { style: "margin:0;color:var(--soft)" }, "Pour en créer plusieurs, séparez-les par une virgule : Kangoo, Twingo, Fox."),
    h("div", { className: "end" }, h("button", { type: "button", className: "l", onclick: fermer }, "Annuler"), h("button", { className: "p" }, "Créer")))); $("sN").focus();
}
function reglerSous(o, s) {
  const n = S.docs.filter(d => d.o === o.id && d.s === s.id).length, l = sousDe(o), i = l.findIndex(x => x.id === s.id);
  const bouger = k => garder(() => { const t = trouver(o).sous; [t[i], t[i + k]] = [t[i + k], t[i]]; }).then(ok => { if (ok) { fermer(); rafraichir(); } });
  fenetre(h("form", { onsubmit: async e => { e.preventDefault(); const nom = $("sN").value.trim(); if (nom && await garder(() => { trouver(o).sous.find(x => x.id === s.id).nom = nom; })) { fermer(); rafraichir(); } } },
    h("h2", {}, "Sous-catégorie"), champ("Nom", h("input", { id: "sN", value: s.nom, required: true, maxLength: 40, autocomplete: "off" })),
    h("div", { className: "btns" }, h("button", { type: "button", disabled: !i, onclick: () => bouger(-1) }, "Placer avant"), h("button", { type: "button", disabled: i === l.length - 1, onclick: () => bouger(1) }, "Placer après"),
      h("button", { type: "button", className: "d", onclick: async () => { if (await demander("Supprimer cette sous-catégorie ?", n ? `Les ${n} papier(s) de « ${s.nom} » sont gardés. Ils reviennent directement dans « ${o.nom} ».` : `« ${s.nom} » est vide.`, "Supprimer") && await garder(() => { const x = trouver(o); x.sous = x.sous.filter(y => y.id !== s.id); for (const d of S.docs) if (d.o === o.id && d.s === s.id) { d.s = ""; d.maj = Date.now(); } })) rafraichir(); } }, "Supprimer")),
    h("div", { className: "end" }, h("button", { type: "button", className: "l", onclick: fermer }, "Annuler"), h("button", { className: "p" }, "Enregistrer"))));
}

/* ---------- ajouter ---------- */
let attente = [], sousVise = "", ongletVise = null, suiteDe = null; // suiteDe : document auquel on ajoute des pages
function choisir(o, doc, s) {
  const ici = C && suite[pos]; ongletVise = o || null; sousVise = o ? s || "" : (ici && ici.s && ici.s.id) || ""; suiteDe = doc || null; attente = [];
  fenetre(h("div", { className: "dl" }, h("h2", {}, doc ? "Ajouter des pages" : "Ajouter un papier"), h("div", { className: "big" }, h("button", { className: "p", onclick: () => $("fCam").click() }, "Prendre une photo"), h("button", { onclick: () => $("fAny").click() }, doc ? "Choisir des images" : "Choisir des images ou des PDF")), h("div", { className: "end" }, h("button", { className: "l", onclick: fermer }, "Annuler"))));
}
async function preparer(f) {
  const d = await f.arrayBuffer(), dbt = new Uint8Array(d.slice(0, 1024)), pdf = String.fromCharCode(...dbt).includes("%PDF-");
  if (pdf) {
    if (suiteDe) throw Error("on ne peut ajouter que des images à ce document");
    let p; try { p = await pdfjsLib.getDocument({ data: new Uint8Array(d.slice(0)), isEvalSupported: false }).promise; } catch (e) { throw Error(e.name === "PasswordException" ? "PDF protégé par un mot de passe" : "PDF illisible"); }
    const n = p.numPages; p.destroy(); return { pdf: true, pages: n, f: { d, t: "application/pdf" }, nom: f.name };
  }
  let m; try { m = await createImageBitmap(f, { imageOrientation: "from-image" }); } catch { throw Error("format non reconnu. Utilisez une photo JPG ou PNG, ou un PDF"); }
  const max = Math.max(m.width, m.height);
  if (d.byteLength < 1.5e6 && max <= 3000 && /jpe?g|png|webp/.test(f.type)) { m.close(); return { pages: 1, f: { d, t: f.type }, nom: f.name }; }
  const e = Math.min(1, 2600 / max), c = document.createElement("canvas"); c.width = m.width * e; c.height = m.height * e; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = "high"; x.drawImage(m, 0, 0, c.width, c.height); m.close();
  const b = await new Promise(ok => c.toBlob(ok, "image/jpeg", .86)); return { pages: 1, f: { d: await b.arrayBuffer(), t: "image/jpeg" }, nom: f.name };
}
async function recevoir(e) {
  const l = [...e.target.files]; e.target.value = ""; if (!l.length) return; dire("Préparation…"); const rates = [];
  for (const f of l) try { attente.push(await preparer(f)); } catch (x) { rates.push(`${f.name} : ${x.message}`); }
  if (rates.length) dire(rates.join(". ")); else $("toast").hidePopover();
  if (!attente.length) return;
  if (suiteDe) {
    const d = suiteDe, n = attente; attente = []; const ids = n.map(() => uid());
    if (await garder(() => { const x = S.docs.find(y => y.id === d.id); x.fichiers.push(...ids); x.pages += n.length; x.poids += n.reduce((a, b) => a + b.f.d.byteLength, 0); x.maj = Date.now(); }, n.map((a, i) => [ids[i], a.f]))) { fermer(); rafraichir(d, d.pages); dire("Pages ajoutées."); }
  } else formulaire();
}
$("fCam").onchange = $("fAny").onchange = recevoir;
const NEUF = "+";
function blocSous(o, s) { // liste des sous-catégories, avec création sur place
  const n = h("input", { id: "fSN", maxLength: 40, placeholder: "Nom de la nouvelle sous-catégorie", "aria-label": "Nom de la nouvelle sous-catégorie", hidden: true, autocomplete: "off" });
  return h("div", { id: "fSB", style: "display:grid;gap:8px" }, champ("Sous-catégorie", h("select", { id: "fS", onchange: e => { n.hidden = e.target.value !== NEUF; n.required = !n.hidden; if (!n.hidden) n.focus(); } }, h("option", { value: "" }, "Aucune"), ...sousDe(o).map(x => h("option", { value: x.id, selected: x.id === s }, x.nom)), h("option", { value: NEUF }, "+ Nouvelle sous-catégorie"))), n);
}
const ongletDe = (c, o) => S.classeurs.find(x => x.id === c).onglets.find(x => x.id === o);
const selOnglet = (c, o) => h("select", { id: "fO", onchange: e => $("fSB").replaceWith(blocSous(ongletDe($("fC").value, e.target.value))) }, ...c.onglets.map((x, i) => h("option", { value: x.id, selected: x.id === o }, `${i + 1}. ${x.nom}`)));
function champsDoc(d) {
  const c0 = S.classeurs.find(c => c.id === d.c), sc = h("select", { id: "fC", onchange: () => { const c = S.classeurs.find(c => c.id === sc.value); $("fO").replaceWith(selOnglet(c)); $("fSB").replaceWith(blocSous(c.onglets[0])); } }, ...S.classeurs.map(c => h("option", { value: c.id, selected: c.id === d.c }, c.nom)));
  return [champ("Nom du papier", h("input", { id: "fT", value: d.titre, required: true, maxLength: 120, autocomplete: "off" })), S.classeurs.length > 1 ? champ("Classeur", sc) : h("input", { id: "fC", type: "hidden", value: d.c }), champ("Intercalaire", selOnglet(c0, d.o)), blocSous(c0.onglets.find(x => x.id === d.o), d.s),
    h("div", { className: "two" }, champ("Date du papier", h("input", { id: "fD", type: "date", value: d.date || "" })), champ("Expire le", h("input", { id: "fE", type: "date", value: d.exp || "" }))),
    champ("Référence, numéro", h("input", { id: "fR", value: d.ref || "", maxLength: 120, autocomplete: "off" })), champ("Note", h("textarea", { id: "fN", rows: 2, value: d.note || "" }))];
}
const lireChamps = () => ({ titre: $("fT").value.trim(), c: $("fC").value, o: $("fO").value, s: $("fS").value, sn: $("fSN").value.trim(), date: $("fD").value, exp: $("fE").value, ref: $("fR").value.trim(), note: $("fN").value.trim() });
// Crée la sous-catégorie demandée dans le formulaire (ou reprend celle du même nom) et complète la fiche.
function poserSous(v) { const o = ongletDe(v.c, v.o); if (v.s === NEUF) { let x = sousDe(o).find(y => plat(y.nom) === plat(v.sn)); if (!x && v.sn) { x = { id: uid(), nom: v.sn }; o.sous = [...sousDe(o), x]; } v.s = x ? x.id : ""; } delete v.sn; return v; }
function formulaire(garde) {
  const im = attente.filter(a => !a.pdf), pf = attente.filter(a => a.pdf), o = ongletVise || (suite[pos] && suite[pos].o && suite[pos].o.id) || C.onglets[0].id;
  const nom = attente[0].nom.replace(/\.[^.]+$/, ""), auto = /^(img|image|photo|pxl|dsc|scan|screenshot|\d)[\d_\- ]*/i.test(nom) && im.length ? "" : nom.replace(/[_]+/g, " ");
  const plusieurs = pf.length > 1 || (pf.length && im.length);
  const f = h("form", { onsubmit: valider }, h("h2", {}, "Ranger ce papier"), h("p", { style: "margin:0;color:var(--soft)" }, [im.length ? `${im.length} image${im.length > 1 ? "s" : ""}` : "", pf.length ? `${pf.length} PDF` : ""].filter(Boolean).join(" et ") + (plusieurs ? ". Chaque PDF devient un papier à part, avec le nom de son fichier." : "")),
    ...champsDoc(garde || { titre: auto, c: C.id, o, s: sousVise, date: auj() }), im.length > 1 ? h("label", { className: "k" }, h("input", { type: "checkbox", id: "fU", checked: true }), "Réunir les images en un seul papier") : null,
    h("div", { className: "end" }, h("button", { type: "button", className: "l", onclick: fermer }, "Annuler"), im.length && !pf.length ? h("button", { type: "button", onclick: () => $("fCam").click() }, "Photo suivante") : null, h("button", { className: "p" }, "Ranger")));
  fenetre(f); if (!garde && !auto) $("fT").focus();
}
async function valider(e) {
  e.preventDefault(); const v = lireChamps(); if (!v.titre) return; const b = e.target.querySelector(".p"); b.disabled = true;
  const im = attente.filter(a => !a.pdf), pf = attente.filter(a => a.pdf), un = !$("fU") || $("fU").checked, docs = [], plus = [];
  const faire = (l, titre) => { const ids = l.map(() => uid()); l.forEach((a, i) => plus.push([ids[i], a.f])); docs.push({ ...v, id: uid(), titre, pdf: !!l[0].pdf, pages: l[0].pdf ? l[0].pages : l.length, fichiers: ids, rot: {}, poids: l.reduce((a, x) => a + x.f.d.byteLength, 0), cree: Date.now() + docs.length, maj: Date.now() }); };
  if (im.length) un ? faire(im, v.titre) : im.forEach((a, i) => faire([a], `${v.titre} ${i + 1}`));
  pf.forEach(a => faire([a], pf.length === 1 && !im.length ? v.titre : a.nom.replace(/\.[^.]+$/, "")));
  if (!await garder(() => { const p = poserSous({ ...v }); for (const d of docs) { d.s = p.s; delete d.sn; } S.docs.push(...docs); }, plus)) { b.disabled = false; return; }
  attente = []; fermer(); allerA(docs[0]); dire(docs.length > 1 ? `${docs.length} papiers rangés.` : "Papier rangé."); navigator.storage?.persist?.().catch(() => {});
}
$("bAdd").onclick = () => choisir();

/* ---------- modifier, enregistrer, jeter ---------- */
$("bZoom").onclick = agrandir;
$("bInfo").onclick = () => {
  const { d, p } = suite[pos];
  fenetre(h("form", { onsubmit: async e => { e.preventDefault(); const v = lireChamps(); if (v.titre && await garder(() => Object.assign(S.docs.find(x => x.id === d.id), poserSous({ ...v }), { maj: Date.now() }))) { fermer(); allerA(S.docs.find(x => x.id === d.id)); dire("Modifié."); } } },
    h("h2", {}, "Modifier"), ...champsDoc(d),
    h("div", { className: "btns" }, h("button", { type: "button", onclick: async () => { if (await garder(() => { const x = S.docs.find(y => y.id === d.id); x.rot = { ...x.rot, [p]: ((x.rot?.[p] || 0) + 90) % 360 }; x.maj = Date.now(); })) { fermer(); rafraichir(d, p); } } }, "Tourner la page"),
      d.pdf ? null : h("button", { type: "button", onclick: () => choisir(d.o, d) }, "Ajouter des pages"),
      d.pdf || d.pages < 2 ? null : h("button", { type: "button", className: "d", onclick: async () => { if (await demander("Retirer cette page ?", `La page ${p + 1} de « ${d.titre} » sera supprimée pour de bon.`, "Retirer") && await garder(() => { const x = S.docs.find(y => y.id === d.id); x.fichiers.splice(p, 1); x.pages--; const r = {}; for (const [k, v] of Object.entries(x.rot || {})) if (+k !== p) r[+k > p ? k - 1 : k] = v; x.rot = r; x.maj = Date.now(); }, [], [d.fichiers[p]])) rafraichir(d, Math.max(0, p - 1)); } }, "Retirer cette page"),
      h("button", { type: "button", className: "d", onclick: () => jeter(d) }, "Mettre à la corbeille")),
    h("div", { className: "end" }, h("button", { type: "button", className: "l", onclick: fermer }, "Annuler"), h("button", { className: "p" }, "Enregistrer"))));
};
async function jeter(d) { if (await garder(() => { const x = S.docs.find(y => y.id === d.id); x.jete = x.maj = Date.now(); })) { fermer(); rafraichir(); dire("Mis à la corbeille.", "Annuler", async () => { await garder(() => { delete S.docs.find(y => y.id === d.id).jete; }); rafraichir(d); }); } }
const propre = s => s.replace(/[\\/:*?"<>|#%\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90) || "Sans nom";
async function sauver(filename, data) {
  const a = h("a", { href: URL.createObjectURL(data), download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return true;
}
// PDF minimal : une image JPEG par page A4.
async function enPdf(d) {
  const enc = new TextEncoder(), morceaux = [], pos = []; let n = 0; const put = x => { const b = typeof x === "string" ? enc.encode(x) : x; morceaux.push(b); n += b.length; };
  put("%PDF-1.4\n"); const N = d.pages, obj = (i, x) => { pos[i] = n; put(`${i} 0 obj\n`); x(); put("\nendobj\n"); };
  obj(1, () => put("<</Type/Catalog/Pages 2 0 R>>")); obj(2, () => put(`<</Type/Pages/Count ${N}/Kids[${Array.from({ length: N }, (_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`));
  for (let i = 0; i < N; i++) {
    const c = await dessiner(d, i, 2600, 2600), j = new Uint8Array(await (await new Promise(ok => c.toBlob(ok, "image/jpeg", .88))).arrayBuffer()), P = c.width > c.height, W = P ? 842 : 595, H = P ? 595 : 842, e = Math.min(W / c.width, H / c.height), w = c.width * e, k = c.height * e, k0 = 3 + i * 3, s = `q ${w.toFixed(2)} 0 0 ${k.toFixed(2)} ${((W - w) / 2).toFixed(2)} ${((H - k) / 2).toFixed(2)} cm /I Do Q`;
    obj(k0, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${k0 + 1} 0 R>>>>/Contents ${k0 + 2} 0 R>>`));
    obj(k0 + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>stream\n`); put(j); put("\nendstream"); });
    obj(k0 + 2, () => put(`<</Length ${s.length}>>stream\n${s}\nendstream`));
  }
  const x = n, T = 3 + N * 3; put(`xref\n0 ${T}\n0000000000 65535 f \n` + pos.slice(1).map(p => String(p).padStart(10, "0") + " 00000 n \n").join("") + `trailer<</Size ${T}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(morceaux, { type: "application/pdf" });
}
$("bExp").onclick = async () => { const { d } = suite[pos]; dire("Préparation du PDF…"); try { const b = d.pdf ? new Blob([(await fichier(d.fichiers[0])).d], { type: "application/pdf" }) : await enPdf(d); if (await sauver(propre(d.titre) + ".pdf", b)) dire("PDF enregistré."); } catch (e) { dire("Enregistrement impossible : " + e.message); } };

/* ---------- réglages du classeur ---------- */
function reglerClasseur(c) {
  let coul = c ? c.c : COUL[S.classeurs.length % COUL.length]; const on = (c ? c.onglets : NOMS.map(n => ({ id: uid(), nom: n }))).map(o => ({ ...o })), liste = h("div", { style: "display:grid;gap:8px" });
  const tracer = () => liste.replaceChildren(...on.map((o, i) => { const n = c ? S.docs.filter(d => d.o === o.id).length : 0; return h("div", { style: "display:grid;grid-template-columns:26px minmax(0,1fr) 46px 46px;gap:6px;align-items:center" }, h("b", {}, i + 1), h("input", { value: o.nom, maxLength: 40, "aria-label": `Nom de l’intercalaire ${i + 1}`, oninput: e => o.nom = e.target.value }), h("button", { type: "button", style: "padding:0", disabled: !i, "aria-label": "Monter", onclick: () => { [on[i - 1], on[i]] = [on[i], on[i - 1]]; tracer(); } }, "↑"), h("button", { type: "button", className: "d", style: "padding:0", disabled: n > 0 || on.length < 2, title: n ? "Contient des papiers" : "", "aria-label": "Supprimer l’intercalaire", onclick: () => { on.splice(i, 1); tracer(); } }, "×")); }), h("button", { type: "button", disabled: on.length >= 12, onclick: () => { on.push({ id: uid(), nom: "" }); tracer(); liste.querySelectorAll("input")[on.length - 1].focus(); } }, on.length >= 12 ? "12 intercalaires au maximum" : "Ajouter un intercalaire")); tracer();
  const cols = h("div", { className: "cols" }); const tc = () => cols.replaceChildren(...COUL.map((x, i) => h("button", { type: "button", style: "--c:" + x, "aria-pressed": x === coul, "aria-label": "Couleur " + (i + 1), onclick: () => { coul = x; tc(); } }))); tc();
  fenetre(h("form", { onsubmit: async e => { e.preventDefault(); const nom = $("rN").value.trim(); if (!nom) return; const id = c ? c.id : uid(), o = on.map((x, i) => ({ ...x, nom: x.nom.trim() || "Intercalaire " + (i + 1) })); if (await garder(() => { if (c) Object.assign(S.classeurs.find(x => x.id === id), { nom, c: coul, onglets: o }); else S.classeurs.push({ id, nom, c: coul, onglets: o }); })) { fermer(); if (c) rafraichir(suite[pos].d); else location.hash = "c-" + id; } } },
    h("h2", {}, c ? "Régler le classeur" : "Nouveau classeur"), champ("Nom sur le dos", h("input", { id: "rN", value: c ? c.nom : "", required: true, maxLength: 28, autocomplete: "off" })), h("div", {}, h("b", {}, "Couleur"), cols), h("b", {}, "Intercalaires"), liste,
    c ? h("button", { type: "button", className: "d", disabled: S.classeurs.length < 2 || S.docs.some(d => d.c === c.id), onclick: async () => { if (await demander("Supprimer ce classeur ?", `« ${c.nom} » est vide. Il sera retiré de l’étagère.`, "Supprimer") && await garder(() => { S.classeurs = S.classeurs.filter(x => x.id !== c.id); })) location.hash = ""; } }, S.docs.some(d => d.c === c.id) ? "Videz-le, corbeille comprise, pour le supprimer" : "Supprimer ce classeur") : null,
    h("div", { className: "end" }, h("button", { type: "button", className: "l", onclick: fermer }, "Annuler"), h("button", { className: "p" }, "Enregistrer"))));
}
$("bSet").onclick = () => reglerClasseur(C);
$("bTrash").onclick = () => {
  const l = S.docs.filter(d => d.jete);
  fenetre(h("div", { className: "dl" }, h("h2", {}, "Corbeille"), ...l.map(d => h("div", { className: "hit" }, h("span", {}, d.titre, h("small", {}, lieu(d))), h("button", { onclick: async () => { if (await garder(() => { const x = S.docs.find(y => y.id === d.id); delete x.jete; x.maj = Date.now(); })) { fermer(); etagere(); dire("Remis dans le classeur."); } } }, "Remettre"))),
    h("div", { className: "end" }, h("button", { onclick: fermer }, "Fermer"), h("button", { className: "d", onclick: async () => { if (await demander("Vider la corbeille ?", `${l.length} papier(s) seront supprimés pour de bon.`, "Vider") && await garder(() => { S.docs = S.docs.filter(d => !d.jete); }, [], l.flatMap(d => d.fichiers))) { etagere(); dire("Corbeille vidée."); } } }, "Vider"))));
};

/* ---------- sauvegarde ZIP : dossiers lisibles + classeur.json ---------- */
$("bSave").onclick = () => fenetre(h("div", { className: "dl" }, h("h2", {}, "Sauvegarder"), h("div", { className: "big" }, h("button", { className: "p", onclick: () => { fermer(); sauvegarder(true); } }, "Protégée par mon code"), h("button", { onclick: () => { fermer(); sauvegarder(false); } }, "Lisible par tous (ZIP)")),
  h("p", { style: "margin:0;color:var(--soft)" }, "La version protégée s’ouvre seulement dans cette appli, avec le code actuel ou la clé de secours. La version ZIP contient vos papiers en clair, rangés par dossiers : gardez-la dans un endroit sûr."), h("div", { className: "end" }, h("button", { className: "l", onclick: fermer }, "Annuler"))));
// Sauvegarde protégée : « CLASSEUR1 », taille de l'en-tête, en-tête JSON (clés enfermées), puis le ZIP chiffré.
const MARQUE = "CLASSEUR1", b64 = u => btoa(String.fromCharCode(...u)), deb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const enTexte = b => ({ sel: b64(b.sel), iv: b64(b.iv), d: b64(b.d), tours: b.tours }), enBoite = b => ({ sel: deb64(b.sel), iv: deb64(b.iv), d: deb64(b.d), tours: b.tours });
async function proteger(zip) { const x = await Coffre.fermer(await zip.arrayBuffer()), t = new TextEncoder(), j = t.encode(JSON.stringify({ code: enTexte(Coffre.boite.code), secours: enTexte(Coffre.boite.secours), iv: b64(x.iv) })), n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, j.length); return new Blob([t.encode(MARQUE), n, j, x.d]); }
const demanderCode = err => new Promise(ok => {
  let r = null; dlg.addEventListener("close", () => ok(r), { once: true });
  fenetre(h("form", { onsubmit: e => { e.preventDefault(); r = { s: $("zC").value, sec: $("zS").checked }; fermer(); } }, h("h2", {}, "Sauvegarde protégée"), h("p", { style: "margin:0" }, err || "Entrez le code que vous aviez le jour de cette sauvegarde."), champ("Code ou clé de secours", h("input", { id: "zC", type: "password", required: true, autocomplete: "off" })), h("label", { className: "k" }, h("input", { id: "zS", type: "checkbox" }), "C’est la clé de secours"), h("div", { className: "end" }, h("button", { type: "button", className: "l", onclick: fermer }, "Annuler"), h("button", { className: "p" }, "Ouvrir"))));
});
async function deproteger(u) {
  const n = MARQUE.length, k = new DataView(u.buffer, u.byteOffset).getUint32(n), j = JSON.parse(new TextDecoder().decode(u.subarray(n + 4, n + 4 + k))), o = { iv: deb64(j.iv), d: u.subarray(n + 4 + k) };
  try { return new Uint8Array(await Coffre.lire(o)); } catch {} // même coffre : pas besoin du code
  const b = { code: enBoite(j.code), secours: enBoite(j.secours) }; let err;
  for (;;) { const r = await demanderCode(err); if (!r) return null; dire("Ouverture…"); const c = await Coffre.essayer(b, r.s, r.sec); if (c) return new Uint8Array(await Coffre.lire(o, c)); err = "Code incorrect. Réessayez."; }
}
async function sauvegarder(protege) {
  const b = $("bSave"); b.disabled = true; dire("Création de la sauvegarde…");
  try {
    const m = []; let err; const z = new fflate.Zip((e, x) => { if (e) err = e; else m.push(x); }), chemins = {}, pris = new Set();
    const mettre = (nom, d) => { const f = new fflate.ZipPassThrough(nom); z.add(f); f.push(d, true); };
    for (const d of S.docs) { const c = S.classeurs.find(x => x.id === d.c), i = c.onglets.findIndex(o => o.id === d.o); for (let k = 0; k < d.fichiers.length; k++) { const f = await fichier(d.fichiers[k]); if (!f) continue; const ext = { "application/pdf": "pdf", "image/png": "png", "image/webp": "webp" }[f.t] || "jpg", r = `${propre(c.nom)}/${pad(i + 1)} ${propre(c.onglets[i].nom)}/${sousVal(c.onglets[i], d) ? propre(sousDe(c.onglets[i]).find(x => x.id === d.s).nom) + "/" : ""}${d.jete ? "Corbeille - " : ""}${d.date ? d.date + " " : ""}${propre(d.titre)}${d.fichiers.length > 1 ? " p" + (k + 1) : ""}`; let n = `${r}.${ext}`, j = 2; while (pris.has(n)) n = `${r} (${j++}).${ext}`; pris.add(n); chemins[d.fichiers[k]] = { n, t: f.t }; mettre(n, new Uint8Array(f.d)); } }
    mettre("classeur.json", new TextEncoder().encode(JSON.stringify({ v: 1, classeurs: S.classeurs, docs: S.docs, chemins }))); z.end(); if (err) throw err;
    const t = Date.now(); const zip = new Blob(m, { type: "application/zip" }); if (await sauver(`Sauvegarde classeurs ${auj()}.${protege ? "classeur" : "zip"}`, protege ? await proteger(zip) : zip)) { await garder(() => { S.sauve = t; }); dire("Sauvegarde envoyée dans Téléchargements. Copiez-la hors du téléphone."); }
  } catch (e) { dire("Sauvegarde impossible : " + e.message); }
  etagere();
}
$("bRest").onclick = () => $("fZip").click();
$("fZip").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return; dire("Lecture de la sauvegarde…");
  try {
    let u = new Uint8Array(await f.arrayBuffer()); if (new TextDecoder().decode(u.subarray(0, MARQUE.length)) === MARQUE) { u = await deproteger(u); if (!u) return; }
    const z = fflate.unzipSync(u); if (!z["classeur.json"]) throw Error("ce fichier n’est pas une sauvegarde de classeur");
    const J = JSON.parse(new TextDecoder().decode(z["classeur.json"])), ici = new Set(S.docs.map(d => d.id)), plus = [], docs = J.docs.filter(d => !ici.has(d.id)).filter(d => d.fichiers.every(i => J.chemins[i] && z[J.chemins[i].n]));
    for (const d of docs) for (const i of d.fichiers) plus.push([i, { d: z[J.chemins[i].n].slice().buffer, t: J.chemins[i].t }]);
    const vierge = !S.docs.length;
    if (await garder(() => { if (vierge) { S.classeurs = J.classeurs; S.sauve = null; } else for (const c of J.classeurs) { const a = S.classeurs.find(x => x.id === c.id); if (!a) S.classeurs.push(c); else for (const o of c.onglets) { const b = a.onglets.find(x => x.id === o.id); if (b) { const m = sousDe(o).filter(x => !sousDe(b).some(y => y.id === x.id) && docs.some(d => d.s === x.id)); if (m.length) b.sous = [...sousDe(b), ...m]; } else if (docs.some(d => d.o === o.id)) a.onglets.push(o); } } S.docs.push(...docs); }, plus)) { etagere(); dire(docs.length ? `${docs.length} papiers restaurés. Rien n’a été écrasé.` : "Tout était déjà dans vos classeurs."); }
  } catch (x) { dire("Restauration impossible : " + x.message); }
};

/* ---------- code d'accès ---------- */
const seuil = (...k) => { $("shelf").hidden = $("binder").hidden = true; $("seuil").hidden = false; $("seuil").replaceChildren(...k); $("seuil").querySelector("input")?.focus(); };
const MINI = 6, conseil = "Au moins 6 signes. Une petite phrase protège bien mieux que des chiffres.";
const saisie = (id, nom, auto) => champ(nom, h("input", { id, type: "password", required: true, autocomplete: auto || "new-password" }));
const erreur = t => h("p", { className: "e", id: "sE", role: "alert" }, t || "");
const attendre = (e, t) => { const b = e.target.querySelector("button.p"); b.disabled = !!t; if (t) { b.dataset.t ??= b.textContent; b.textContent = t; } else b.textContent = b.dataset.t; };
function deuxCodes() { const a = $("c1").value, b = $("c2").value; return a.length < MINI ? "Le code doit avoir au moins 6 signes." : a !== b ? "Les deux codes sont différents." : ""; }
function premierPas() {
  seuil(h("form", { onsubmit: async e => {
    e.preventDefault(); const x = deuxCodes(); $("sE").textContent = x; if (x) return; attendre(e, "Création…");
    try { const s = await Coffre.creer($("c1").value); S = nouveau(); montrerSecours(s, () => ecrire([], [], Coffre.boite).then(entrer)); } catch (err) { $("sE").textContent = "Création impossible : " + err.message; attendre(e); }
  } }, h("img", { src: "icone-192.png", alt: "" }), h("h1", {}, "Choisir un code"), h("p", {}, "Il chiffre vos papiers et sera demandé à chaque ouverture."), saisie("c1", "Code"), saisie("c2", "Le même code, encore une fois"), h("p", { style: "color:var(--soft)" }, conseil), erreur(), h("button", { className: "p" }, "Continuer")));
}
function montrerSecours(s, suite) {
  const b = h("button", { className: "p", disabled: true, onclick: () => { b.disabled = true; suite().catch(e => { b.disabled = false; $("sE").textContent = "Enregistrement impossible : " + e.message; }); } }, "Ouvrir mes classeurs");
  seuil(h("div", { className: "f" }, h("h1", {}, "Clé de secours"), h("p", {}, "Recopiez-la sur papier et gardez-la hors du téléphone. Elle ouvre vos papiers si vous oubliez le code. Elle ne sera plus affichée."), h("div", { className: "cle" }, s), h("p", {}, h("b", {}, "Sans le code ni cette clé, vos papiers sont perdus. "), "Personne ne peut les récupérer."), h("label", { className: "k" }, h("input", { type: "checkbox", onchange: e => { b.disabled = !e.target.checked; } }), "Je l’ai recopiée"), erreur(), b));
}
function deverrouiller() {
  seuil(h("form", { onsubmit: async e => { e.preventDefault(); $("sE").textContent = ""; attendre(e, "Ouverture…"); if (await Coffre.ouvrir($("c0").value)) { try { await charger(); } catch (x) { $("sE").textContent = "Lecture impossible : " + x.message; attendre(e); } } else { attendre(e); $("sE").textContent = "Code incorrect."; $("c0").select(); } } },
    h("img", { src: "icone-192.png", alt: "" }), h("h1", {}, "Mes classeurs"), saisie("c0", "Votre code", "current-password"), erreur(), h("button", { className: "p" }, "Ouvrir"), h("button", { type: "button", className: "l", onclick: codePerdu }, "J’ai oublié mon code")));
}
function codePerdu() {
  seuil(h("form", { onsubmit: async e => {
    e.preventDefault(); const x = deuxCodes(); $("sE").textContent = x; if (x) return; attendre(e, "Vérification…"); const s = $("cS").value;
    if (!await Coffre.ouvrir(s, true)) { attendre(e); $("sE").textContent = "Clé de secours incorrecte."; return; }
    try { const b = await Coffre.changer(s, true, $("c1").value); await poserBoite(b); await charger(); } catch (err) { attendre(e); $("sE").textContent = "Changement impossible : " + err.message; }
  } }, h("h1", {}, "Code oublié"), champ("Clé de secours", h("input", { id: "cS", required: true, autocomplete: "off", autocapitalize: "characters", spellcheck: false })), saisie("c1", "Nouveau code"), saisie("c2", "Le même code, encore une fois"), erreur(), h("button", { className: "p" }, "Changer le code"), h("button", { type: "button", className: "l", onclick: deverrouiller }, "Retour")));
}
const poserBoite = b => new Promise((ok, ko) => { const t = base.transaction("etat", "readwrite"); t.objectStore("etat").put(b, "boite"); t.oncomplete = () => { Coffre.boite = b; ok(); }; t.onerror = t.onabort = () => ko(t.error || Error("écriture refusée")); });
$("bCode").onclick = () => fenetre(h("form", { onsubmit: async e => {
  e.preventDefault(); const x = deuxCodes(); $("sE").textContent = x; if (x) return; attendre(e, "Changement…");
  try { const b = await Coffre.changer($("c0").value, false, $("c1").value); await poserBoite(b); fermer(); dire("Code changé. La clé de secours reste la même."); } catch (err) { attendre(e); $("sE").textContent = err.name === "OperationError" ? "Code actuel incorrect." : "Changement impossible : " + err.message; }
} }, h("h2", {}, "Changer le code"), saisie("c0", "Code actuel", "current-password"), saisie("c1", "Nouveau code"), saisie("c2", "Le même code, encore une fois"), h("p", { style: "margin:0;color:var(--soft)" }, conseil + " Les anciennes sauvegardes protégées gardent l’ancien code."), erreur(), h("div", { className: "end" }, h("button", { type: "button", className: "l", onclick: fermer }, "Annuler"), h("button", { className: "p" }, "Changer"))));
// Verrouiller = recharger : la clé et les papiers ouverts quittent la mémoire.
const verrouiller = () => file.then(() => location.reload()); $("bVerr").onclick = verrouiller;
let cache = 0, actif = Date.now(); const libre = () => Coffre.ouvert && S && !attente.length;
document.addEventListener("visibilitychange", () => { if (document.hidden) cache = Date.now(); else if (cache && Date.now() - cache > 3e5 && libre()) verrouiller(); });
for (const x of ["pointerdown", "keydown"]) addEventListener(x, () => actif = Date.now(), true);
setInterval(() => { if (Date.now() - actif > 6e5 && libre() && !dlg.open) verrouiller(); }, 3e4);

/* ---------- départ ---------- */
async function charger() { S = JSON.parse(new TextDecoder().decode(await Coffre.lire(await lire("etat", "s")))); entrer(); }
function entrer() { $("seuil").hidden = true; $("seuil").replaceChildren(); route(); navigator.storage?.persist?.().catch(() => {}); recuperer(); }
// Fichiers partagés depuis une autre appli (scanner, galerie, messagerie)
async function recuperer() {
  if (!window.caches || !await caches.has("partage")) return; const c = await caches.open("partage"), l = [];
  for (const r of await c.keys()) { const x = await c.match(r); l.push(new File([await x.blob()], decodeURIComponent(x.headers.get("x-nom") || "Document"), { type: x.headers.get("content-type") })); }
  await caches.delete("partage"); if (!l.length) return;
  if (!C) { C = S.classeurs[0]; history.replaceState(null, "", "#c-" + C.id); route(); } ongletVise = suiteDe = null; sousVise = ""; attente = []; recevoir({ target: { files: l, value: "" } });
}
let inviter; addEventListener("beforeinstallprompt", e => { e.preventDefault(); inviter = e; $("bInst").hidden = false; });
$("bInst").onclick = async () => { inviter.prompt(); await inviter.userChoice; $("bInst").hidden = true; };
dlg.addEventListener("close", () => { if (!$("fT")?.isConnected || !dlg.open) attente = []; });
async function demarrer() {
  try {
    if (!window.isSecureContext || !crypto.subtle) throw Error("l’appli doit être ouverte en https");
    base = await ouvrir(); base.onversionchange = () => base.close(); Coffre.boite = await lire("etat", "boite"); Coffre.boite ? deverrouiller() : premierPas();
  } catch (e) { seuil(h("div", { className: "f" }, h("h1", {}, "Mes classeurs"), h("p", {}, "Ouverture impossible : " + e.message + ". Utilisez Chrome, hors navigation privée."))); }
}
// Un seul onglet à la fois, pour ne pas écraser ce qui est rangé dans l'autre.
const garderOnglet = o => navigator.locks.request("mes-classeurs", o, v => { if (!v) { seuil(h("div", { className: "f" }, h("h1", {}, "Déjà ouvert"), h("p", {}, "L’appli est ouverte dans un autre onglet ou une autre fenêtre."), h("button", { className: "p", onclick: () => garderOnglet({ steal: true }) }, "Utiliser ici"))); return; } demarrer(); return new Promise(() => {}); }).catch(() => { if (base) base.close(); S = null; seuil(h("div", { className: "f" }, h("h1", {}, "Ouvert ailleurs"), h("button", { className: "p", onclick: () => location.reload() }, "Revenir ici"))); });
navigator.locks ? garderOnglet({ ifAvailable: true }) : demarrer();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").then(r => {
  const voir = w => w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) dire("Nouvelle version disponible.", "Installer", () => { navigator.serviceWorker.addEventListener("controllerchange", verrouiller, { once: true }); w.postMessage("maj"); }); });
  r.addEventListener("updatefound", () => voir(r.installing));
}).catch(() => {});
