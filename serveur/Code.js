/**
 * ============================================================
 *  GARDE CHASSE — registre d'Enorial, garde forestier
 *  Tourne sur le serveur Cloudflare « tavernes » (adresse …/garde-chasse),
 *  données dans la base D1 « tavernes » (tables garde-chasse_lignes / _props / _cache).
 *  Trois registres : la trésorerie, les chasseurs sous permis (permis à vie),
 *  les ressources de la compagnie de chasse (prix d'achat / de vente, stock).
 * ============================================================
 */

// ---------- Structure de la base ----------
const TABLES = {
  Comptes:    ['nom', 'role', 'admin', 'actif', 'mdp_hash', 'mdp_sel'],
  Chasseurs:  ['id', 'nom', 'race', 'permis', 'delivre_le', 'prix', 'delivre_par', 'statut', 'motif', 'note', 'mouvement', 'paye', 'fin_essai'],   // statut : valide / essai / retire ; paye : déjà versé (vide = tout le prix) ; fin_essai : date limite pour payer le reste
  Ressources: ['id', 'nom', 'categorie', 'prix_achat', 'prix_vente', 'stock', 'seuil', 'actif', 'note', 'prix_vente_hb', 'alias', 'stock_max'],   // seuil : stock minimum (à racheter en dessous) ; stock_max : à ne pas dépasser (0 = pas de limite) ; prix_vente : vente à la Brèche ; prix_vente_hb : vente hors Brèche ; alias : autres noms (JSON) pour les captures
  Mouvements: ['id', 'date', 'type', 'sens', 'montant', 'ressource', 'quantite', 'prix_unitaire', 'tiers', 'libelle', 'par', 'groupe', 'lieu', 'chasseur', 'client', 'contrat'],   // lieu d'une vente : breche / hors ; chasseur : id du chasseur à qui l'on rachète son gibier ; client / contrat : vente à un client régulier, livraison d'un contrat
  Clients:    ['id', 'nom', 'genre', 'contact', 'remise', 'prix', 'note', 'actif', 'localite'],   // prix : prix spéciaux { id ressource : prix } (JSON) ; remise : % sur les autres ressources
  Contrats:   ['id', 'numero', 'client', 'cree_le', 'echeance', 'lieu', 'statut', 'lignes', 'note', 'par', 'type'],   // type : vente / achat / echange ; statut : en_cours / livre / clos / annule ; lignes : [{ ressource, sens (donne / recoit), quantite, prix, livre }] (JSON)
  Parametres: ['cle', 'valeur'],
  Journal:    ['id', 'date', 'par', 'action', 'detail', 'changements', 'annule', 'annule_par', 'annule_le']   // traçabilité : chaque action et les lignes qu'elle a changées (avant / après), pour pouvoir l'effacer
};
const PARAMETRES_DEFAUT_ = { nom: 'Garde chasse', sous_titre: 'Registre du garde forestier', prix_permis: '500', coffre_depart: '0' };
const RESSOURCES_DEPART_ = [
  ['Peau de cerf', 'Peaux'], ['Peau de loup', 'Peaux'], ['Peau d\'ours', 'Peaux'], ['Peau de sabre-chat', 'Peaux'], ['Peau de lapin', 'Peaux'],
  ['Viande de cerf', 'Viandes'], ['Viande de lapin', 'Viandes'], ['Cuissot de chèvre', 'Viandes'], ['Viande d\'ours', 'Viandes'],
  ['Bois de cerf', 'Trophées'], ['Griffes d\'ours', 'Trophées'], ['Dents de sabre-chat', 'Trophées'], ['Croc de loup', 'Trophées'],
  ['Flèche de fer', 'Matériel'], ['Arc long', 'Matériel'], ['Piège à mâchoires', 'Matériel'], ['Sel', 'Matériel']
];
const RACES_ = ['Nordique', 'Impérial', 'Bréton', 'Rougegarde', 'Altmer', 'Bosmer', 'Dunmer', 'Orque', 'Khajiit', 'Argonien'];
const DUREE_ESSAI_ = 7;   // jours d'essai quand le chasseur ne paie que la moitié du permis
const DUREE_SESSION_ = 21600;   // 6 h, prolongée à chaque action

// ---------- Point d'entrée ----------
const PUBLIQUES_ = { etatConnexion: 1, connexion: 1, deconnexion: 1, appel: 1, verifierChasseur: 1 };
function doPost(e) {
  let reponse;
  try {
    preparer_();
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!PUBLIQUES_[q.fn]) throw new Error('Fonction inconnue : ' + q.fn);
    const args = Array.isArray(q.args) ? q.args : [];
    const data = q.fn === 'etatConnexion' ? etatConnexion() : q.fn === 'connexion' ? connexion(args[0], args[1]) : q.fn === 'deconnexion' ? deconnexion(args[0]) : q.fn === 'verifierChasseur' ? verifierChasseur(args[0]) : appel(args[0], args[1], args[2]);
    reponse = { ok: true, data };
  } catch (err) {
    reponse = { ok: false, erreur: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(reponse)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Base ----------
function classeur_() { return SpreadsheetApp.getActiveSpreadsheet(); }
/** Crée les onglets manquants (et les colonnes ajoutées depuis), puis les données de départ la première fois. */
function preparer_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('PRET') === '11') return;
  const ss = classeur_();
  Object.keys(TABLES).forEach(n => {
    const f = ss.getSheetByName(n) || ss.insertSheet(n), cols = TABLES[n];
    const ent = f.getLastRow() ? f.getRange(1, 1, 1, Math.max(1, f.getLastColumn())).getValues()[0].map(String) : [];
    if (!ent.length || ent.every(x => !x)) f.getRange(1, 1, 1, cols.length).setValues([cols]);
    else { const manque = cols.filter(c => ent.indexOf(c) < 0); if (manque.length) f.getRange(1, ent.length + 1, 1, manque.length).setValues([manque]); }
  });
  if (!props.getProperty('PRET')) {
    Object.keys(PARAMETRES_DEFAUT_).forEach(k => ecrire_('Parametres', { cle: k, valeur: PARAMETRES_DEFAUT_[k] }, 'cle'));
    if (!lire_('Comptes').length) ecrire_('Comptes', { nom: 'Enorial', role: 'Garde forestier', admin: '1', actif: '1', mdp_hash: '', mdp_sel: '' }, 'nom');
    if (!lire_('Ressources').length) RESSOURCES_DEPART_.forEach(r => ecrire_('Ressources', { id: uid_('r'), nom: r[0], categorie: r[1], prix_achat: '0', prix_vente: '0', stock: '0', seuil: '0', actif: '1', note: '' }));
  }
  props.setProperty('PRET', '11');
}
/** Lignes d'un onglet en objets ({ colonne: valeur }, _ligne = numéro de ligne). */
function lire_(table) {
  const f = classeur_().getSheetByName(table);
  if (!f || f.getLastRow() < 2) return [];
  const v = f.getDataRange().getValues(), ent = v[0].map(String);
  const res = [];
  for (let i = 1; i < v.length; i++) {
    if (v[i].every(x => x === '' || x == null)) continue;
    const o = { _ligne: i + 1 };
    ent.forEach((c, j) => { if (c) o[c] = v[i][j] instanceof Date ? v[i][j].toISOString() : String(v[i][j] == null ? '' : v[i][j]); });
    res.push(o);
  }
  return res;
}
/** Écrit un objet : met à jour la ligne de même clé (id par défaut) ou l'ajoute. */
function ecrire_(table, o, cle) {
  cle = cle || 'id';
  const f = classeur_().getSheetByName(table), ent = f.getRange(1, 1, 1, f.getLastColumn()).getValues()[0].map(String);
  const ligne = ent.map(c => (c && o[c] != null ? o[c] : ''));
  let n = o._ligne;
  if (!n && o[cle]) { const ex = lire_(table).find(x => x[cle] === String(o[cle])); if (ex) n = ex._ligne; }
  if (JRN_ && table !== 'Journal') noter_(table, n ? lire_(table).find(x => x._ligne === n) || null : null, o);
  if (n) f.getRange(n, 1, 1, ligne.length).setValues([ligne]);
  else { f.appendRow(ligne); o._ligne = f.getLastRow(); }
  return o;
}
function supprimer_(table, n) {
  if (JRN_ && table !== 'Journal') { const av = lire_(table).find(x => x._ligne === n); if (av) noter_(table, av, null); }
  classeur_().getSheetByName(table).deleteRow(n);
}
const sans_ = o => { const r = Object.assign({}, o); delete r._ligne; delete r.mdp_hash; delete r.mdp_sel; return r; };
function uid_(p) { return p + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function maintenant_() { return Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd HH:mm'); }
function dansJours_(n) { return Utilities.formatDate(new Date(Date.now() + n * 86400000), 'Europe/Paris', 'yyyy-MM-dd HH:mm').slice(0, 10); }
function texte_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 200); }
function normal_(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
/** Arrondi au centième : les prix et montants acceptent deux décimales (ex. 2,50). */
function arr2_(n) { return Math.round(n * 100) / 100; }
function montant_(v, quoi) {
  const n = arr2_(Number(String(v).replace(',', '.').replace(/\s/g, '')));
  if (!isFinite(n) || n < 0) throw new Error((quoi || 'Montant') + ' invalide.');
  if (n > 100000000) throw new Error((quoi || 'Montant') + ' trop élevé.');
  return n;
}
function entier_(v, min, max, quoi) {
  const n = Math.round(Number(v));
  if (!isFinite(n) || n < min || n > max) throw new Error((quoi || 'Quantité') + ' invalide.');
  return n;
}
function params_() { const p = Object.assign({}, PARAMETRES_DEFAUT_); lire_('Parametres').forEach(x => { p[x.cle] = x.valeur; }); return p; }
function solde_() {
  return arr2_((Number(params_().coffre_depart) || 0) + lire_('Mouvements').reduce((t, m) => t + (m.sens === 'entree' ? 1 : m.sens === 'sortie' ? -1 : 0) * (Number(m.montant) || 0), 0));
}
function mouvement_(qui, o) {
  const m = Object.assign({ id: uid_('m'), date: maintenant_(), type: '', sens: '', montant: '0', ressource: '', quantite: '', prix_unitaire: '', tiers: '', libelle: '', par: qui.nom, groupe: '' }, o);
  m.montant = String(m.montant);
  return ecrire_('Mouvements', m);
}

// ---------- Comptes et sessions ----------
function hacher_(mdp, sel) {
  let h = String(sel) + '|' + String(mdp);
  for (let i = 0; i < 300; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + '|' + sel));
  return h;
}
function verifierMdp_(m) { if (String(m).length < 4) throw new Error('Le mot de passe doit faire au moins 4 caractères.'); }
/** Avant connexion : nom de l'appli et liste des comptes actifs (sans secret). */
function etatConnexion() {
  const p = params_();
  return { nom: p.nom, sous_titre: p.sous_titre, comptes: lire_('Comptes').filter(c => c.actif === '1').map(c => ({ nom: c.nom, role: c.role, aMdp: !!c.mdp_hash })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) };
}
function connexion(nom, mdp) {
  const cache = CacheService.getScriptCache(), cle = 'essais_' + normal_(nom);
  const essais = Number(cache.get(cle) || 0);
  if (essais >= 8) throw new Error('Trop d\'essais : réessayez dans quelques minutes.');
  const c = lire_('Comptes').find(x => x.actif === '1' && normal_(x.nom) === normal_(nom));
  if (!c) throw new Error('Compte inconnu.');
  let premiere = false;
  if (!c.mdp_hash) {
    // un compte sans mot de passe : seul l'administrateur choisit le sien à sa première connexion, tant qu'aucun administrateur n'est protégé
    const libre = c.admin === '1' && !lire_('Comptes').some(x => x.actif === '1' && x.admin === '1' && x.mdp_hash);
    if (!libre) throw new Error('Ce compte n\'a pas encore de mot de passe : demandez à Enorial de vous en donner un.');
    verifierMdp_(mdp);
    c.mdp_sel = Utilities.getUuid(); c.mdp_hash = hacher_(mdp, c.mdp_sel); ecrire_('Comptes', c, 'nom'); premiere = true;
  } else if (hacher_(mdp, c.mdp_sel) !== c.mdp_hash) {
    cache.put(cle, String(essais + 1), 600);
    throw new Error('Mot de passe incorrect.');
  }
  cache.remove(cle);
  const jeton = Utilities.getUuid();
  cache.put('sess_' + jeton, JSON.stringify({ nom: c.nom, emp: c.mdp_hash.slice(0, 16) }), DUREE_SESSION_);
  return { jeton, premiere, donnees: donnees_(c) };
}
function deconnexion(jeton) { CacheService.getScriptCache().remove('sess_' + jeton); return true; }
function compteDe_(jeton) {
  const cache = CacheService.getScriptCache(), s = jeton && cache.get('sess_' + jeton);
  if (!s) throw new Error('SESSION: Votre session a expiré, reconnectez-vous.');
  const o = JSON.parse(s), c = lire_('Comptes').find(x => x.nom === o.nom && x.actif === '1');
  if (!c || !c.mdp_hash || c.mdp_hash.slice(0, 16) !== o.emp) throw new Error('SESSION: Votre session a expiré, reconnectez-vous.');
  cache.put('sess_' + jeton, s, DUREE_SESSION_);
  return c;
}

// ---------- Actions ----------
const ACTIONS_ = {
  donnees: [0, c => donnees_(c)],
  monMotDePasse: [0, (c, a) => monMotDePasse_(c, a)],
  // trésorerie
  operation: [0, (c, a) => operation_(c, a)],
  ajusterCoffre: [0, (c, a) => ajusterCoffre_(c, a)],
  annulerMouvement: [1, (c, a) => annulerMouvement_(c, a)],
  // chasseurs
  delivrerPermis: [0, (c, a) => delivrerPermis_(c, a)],
  modifierChasseur: [0, (c, a) => modifierChasseur_(c, a)],
  statutPermis: [1, (c, a) => statutPermis_(c, a)],
  solderPermis: [0, (c, a) => solderPermis_(c, a)],
  // ressources
  enregistrerRessource: [0, (c, a) => enregistrerRessource_(c, a)],
  supprimerRessource: [1, (c, a) => supprimerRessource_(c, a)],
  echange: [0, (c, a) => echange_(c, a)],
  inventaire: [0, (c, a) => inventaire_(c, a)],
  inventaireCapture: [0, (c, a) => inventaireCapture_(c, a)],
  // commerce
  enregistrerClient: [0, (c, a) => enregistrerClient_(c, a)],
  enregistrerContrat: [0, (c, a) => enregistrerContrat_(c, a)],
  statutContrat: [0, (c, a) => statutContrat_(c, a)],
  echangerContrat: [0, (c, a) => echangerContrat_(c, a)],
  // administration
  enregistrerCompte: [1, (c, a) => enregistrerCompte_(c, a)],
  parametres: [1, (c, a) => parametres_(c, a)],
  // traçabilité
  annulerJournal: [1, (c, a) => annulerJournal_(c, a)]
};
function appel(jeton, action, args) {
  const def = ACTIONS_[action];
  if (!def) throw new Error('Action inconnue : ' + action);
  const c = compteDe_(jeton);
  if (def[0] && c.admin !== '1') throw new Error('Réservé à l\'administrateur.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  JRN_ = action === 'donnees' ? null : [];
  try {
    const r = def[1](c, args || {});
    if (JRN_) { journaliser_(c, action, args || {}, JRN_); if (r && r.moi) r.journal = journalPublic_(); }
    return r;
  } finally { JRN_ = null; lock.releaseLock(); }
}

// ---------- Traçabilité : journal des actions, chacune peut être effacée (ses changements sont défaits) ----------
let JRN_ = null;   // changements de l'action en cours : [{ t: table, k: clé, av: ligne avant (null = créée), ap: ligne après (null = supprimée) }]
const JOURNAL_JOURS_ = 90;
const NON_EFFACABLES_ = { monMotDePasse: 1, annulerJournal: 1 };
const LIB_ACTIONS_ = { operation: 'Opération de trésorerie', ajusterCoffre: 'Ajustement du coffre', annulerMouvement: 'Mouvement annulé', delivrerPermis: 'Permis délivré', modifierChasseur: 'Fiche de chasseur modifiée', statutPermis: 'Permis retiré ou rétabli', solderPermis: 'Reste du permis encaissé',
  enregistrerRessource: 'Ressource enregistrée', supprimerRessource: 'Ressource supprimée', echange: 'Achat / vente', inventaire: 'Inventaire', inventaireCapture: 'Inventaire par capture', enregistrerClient: 'Client enregistré', enregistrerContrat: 'Contrat enregistré',
  statutContrat: 'Contrat clos ou rouvert', echangerContrat: 'Échange de contrat', enregistrerCompte: 'Compte enregistré', parametres: 'Réglages modifiés', monMotDePasse: 'Mot de passe changé', annulerJournal: 'Action effacée' };
const cleDe_ = t => t === 'Comptes' ? 'nom' : t === 'Parametres' ? 'cle' : 'id';
const copie_ = o => { if (!o) return null; const r = Object.assign({}, o); delete r._ligne; delete r._nouveau; return r; };
function noter_(t, av, ap) {
  const k = String((ap || av)[cleDe_(t)]), ex = JRN_.find(x => x.t === t && x.k === k);
  if (ex) ex.ap = copie_(ap); else JRN_.push({ t, k, av: copie_(av), ap: copie_(ap) });
}
const nomLigne_ = (t, o) => o ? (t === 'Mouvements' ? o.libelle : t === 'Contrats' ? 'contrat ' + o.numero : t === 'Parametres' ? o.cle : o.nom) || '' : '';
function decrire_(action, a, ch) {
  let lib = LIB_ACTIONS_[action] || action;
  if (action === 'echange') lib = a.contrat ? (a.sens === 'achat' ? 'Réception de contrat' : 'Livraison de contrat') : a.sens === 'achat' ? 'Achat' : 'Vente';
  if (action === 'operation') lib = a.sens === 'sortie' ? 'Dépense' : 'Recette';
  const mv = ch.filter(x => x.t === 'Mouvements' && (!x.av || !x.ap)).map(x => (x.ap ? '' : 'annulé : ') + nomLigne_('Mouvements', x.ap || x.av));
  const liste = l => l.slice(0, 4).join(' ; ') + (l.length > 4 ? ' … (+' + (l.length - 4) + ')' : '');
  if (mv.length) return (action === 'operation' ? lib + ' — ' : '') + liste(mv);   // les libellés des mouvements disent déjà tout (« Vente à la Brèche — Peau de loup × 3 »)
  const noms = [...new Set(ch.map(x => nomLigne_(x.t, x.ap || x.av)).filter(Boolean))];
  return lib + (noms.length ? ' — ' + liste(noms) : '');
}
function journaliser_(c, action, a, ch) {
  ch = ch.filter(x => (x.av || x.ap) && JSON.stringify(x.av) !== JSON.stringify(x.ap));
  if (!ch.length && action !== 'monMotDePasse') return;
  ecrire_('Journal', { id: uid_('j'), date: maintenant_(), par: c.nom, action, detail: a.__detail || decrire_(action, a, ch), changements: NON_EFFACABLES_[action] ? '[]' : JSON.stringify(ch), annule: '', annule_par: '', annule_le: '' });
  // on ne garde que les 90 derniers jours (au plus 20 lignes retirées à la fois)
  const limite = dansJours_(-JOURNAL_JOURS_);
  lire_('Journal').filter(x => x.date.slice(0, 10) < limite).slice(0, 20).sort((p, q) => q._ligne - p._ligne).forEach(x => supprimer_('Journal', x._ligne));
}
const CHAMPS_CACHES_ = { mdp_hash: 1, mdp_sel: 1 };
/** Ce que l'action a changé, en lignes lisibles. */
function resumer_(ch) {
  return ch.map(x => {
    const nom = nomLigne_(x.t, x.ap || x.av) || x.k;
    if (!x.av) return x.t + ' : ajout de ' + nom;
    if (!x.ap) return x.t + ' : suppression de ' + nom;
    const f = Object.keys(Object.assign({}, x.av, x.ap)).filter(k => !CHAMPS_CACHES_[k] && String(x.av[k] == null ? '' : x.av[k]) !== String(x.ap[k] == null ? '' : x.ap[k]))
      .map(k => { const p = String(x.av[k] == null ? '' : x.av[k]), q = String(x.ap[k] == null ? '' : x.ap[k]); return k + (p.length > 40 || q.length > 40 ? ' modifié' : ' : ' + (p || '∅') + ' → ' + (q || '∅')); });
    return x.t + ' : ' + nom + (f.length ? ' (' + f.join(', ') + ')' : (CHAMPS_CACHES_.mdp_hash && x.t === 'Comptes' ? ' (mot de passe)' : ''));
  });
}
function journalPublic_() {
  return lire_('Journal').slice(-400).reverse().map(x => { const ch = json_(x.changements, []);
    return { id: x.id, date: x.date, par: x.par, action: x.action, detail: x.detail, annule: x.annule === '1', annule_par: x.annule_par, annule_le: x.annule_le, effacable: ch.length > 0 && !NON_EFFACABLES_[x.action], resume: resumer_(ch) }; });
}
/** Efface une action : chaque ligne qu'elle a changée revient comme avant, sans écraser ce qui a été changé depuis (le stock est corrigé de l'écart). */
function annulerJournal_(c, a) {
  const e = lire_('Journal').find(x => x.id === String(a.id));
  if (!e) throw new Error('Action introuvable dans le journal.');
  if (e.annule === '1') throw new Error('Cette action a déjà été effacée.');
  const ch = json_(e.changements, []);
  if (!ch.length || NON_EFFACABLES_[e.action]) throw new Error('Cette action ne peut pas être effacée.');
  const gardes = [], txt = v => String(v == null ? '' : v);
  ch.slice().reverse().forEach(x => {
    const k = cleDe_(x.t), cur = lire_(x.t).find(r => r[k] === x.k);
    if (!x.av) { if (cur) supprimer_(x.t, cur._ligne); return; }           // créée par l'action : on la retire
    if (!x.ap) { if (!cur) ecrire_(x.t, Object.assign({}, x.av), k); return; }   // supprimée par l'action : on la remet
    if (!cur) { gardes.push(nomLigne_(x.t, x.av) + ' (supprimé depuis)'); return; }
    const n = Object.assign({}, cur);
    Object.keys(x.av).forEach(f => {
      const av = txt(x.av[f]), ap = txt(x.ap[f]), co = txt(cur[f]);
      if (av === ap || co === av) return;
      if (co === ap) n[f] = x.av[f];
      else if (f === 'stock' || f === 'paye') n[f] = String(Math.max(0, arr2_((Number(co) || 0) - ((Number(ap) || 0) - (Number(av) || 0)))));
      else gardes.push(nomLigne_(x.t, cur) + ' : ' + f);
    });
    ecrire_(x.t, n, k);
  });
  Object.assign(e, { annule: '1', annule_par: c.nom, annule_le: maintenant_() });
  ecrire_('Journal', e);
  a.__detail = 'Action effacée — ' + e.detail + ' (du ' + e.date.split(' ')[0].split('-').reverse().join('/') + ' par ' + e.par + ')';
  return Object.assign(donnees_(c), { gardes });
}
function donnees_(c) {
  const p = params_();
  return {
    moi: { nom: c.nom, role: c.role, admin: c.admin === '1' },
    params: { nom: p.nom, sous_titre: p.sous_titre, prix_permis: Number(p.prix_permis) || 0, coffre_depart: Number(p.coffre_depart) || 0 },
    solde: solde_(),
    races: RACES_,
    chasseurs: lire_('Chasseurs').map(x => Object.assign(sans_(x), { reste: resteAPayer_(x), etat: etatPermis_(x) })),
    ressources: lire_('Ressources').map(r => Object.assign(sans_(r), { prix_achat: Number(r.prix_achat) || 0, prix_vente: Number(r.prix_vente) || 0, prix_vente_hb: Number(r.prix_vente_hb) || 0, stock: Number(r.stock) || 0, seuil: Number(r.seuil) || 0, stock_max: Number(r.stock_max) || 0, alias: json_(r.alias, []) })),
    mouvements: lire_('Mouvements').map(m => Object.assign(sans_(m), { montant: Number(m.montant) || 0, quantite: m.quantite === '' ? '' : Number(m.quantite), prix_unitaire: m.prix_unitaire === '' ? '' : Number(m.prix_unitaire) })).reverse(),
    clients: lire_('Clients').map(x => Object.assign(sans_(x), { remise: Number(x.remise) || 0, prix: json_(x.prix, {}) })),
    contrats: lire_('Contrats').map(x => { const type = typeContrat_(x); return Object.assign(sans_(x), { type, lignes: json_(x.lignes, []).map(l => Object.assign(l, { sens: sensLigne_(type, l) })) }); }),
    journal: journalPublic_(),
    comptes: c.admin === '1' ? lire_('Comptes').map(x => Object.assign(sans_(x), { aMdp: !!x.mdp_hash })) : []
  };
}
function monMotDePasse_(c, a) {
  if (hacher_(a.ancien, c.mdp_sel) !== c.mdp_hash) throw new Error('Mot de passe actuel incorrect.');
  verifierMdp_(a.nouveau);
  c.mdp_sel = Utilities.getUuid(); c.mdp_hash = hacher_(a.nouveau, c.mdp_sel); ecrire_('Comptes', c, 'nom');
  return { jeton: null, ok: true };
}

// Trésorerie : recette ou dépense libre
function operation_(c, a) {
  const sens = a.sens === 'sortie' ? 'sortie' : 'entree', m = montant_(a.montant);
  if (!m) throw new Error('Indiquez un montant.');
  const lib = texte_(a.libelle, 120);
  if (!lib) throw new Error('Indiquez le motif.');
  mouvement_(c, { type: sens === 'entree' ? 'recette' : 'depense', sens, montant: m, tiers: texte_(a.tiers, 80), libelle: lib });
  return donnees_(c);
}
/** Le coffre réel ne correspond pas au registre : on note l'écart. */
function ajusterCoffre_(c, a) {
  const reel = montant_(a.reel, 'Montant du coffre'), ecart = reel - solde_();
  if (!ecart) throw new Error('Le coffre correspond déjà au registre.');
  mouvement_(c, { type: 'ajustement', sens: ecart > 0 ? 'entree' : 'sortie', montant: Math.abs(ecart), libelle: 'Ajustement du coffre' + (texte_(a.motif, 120) ? ' — ' + texte_(a.motif, 120) : '') });
  return donnees_(c);
}
/** Annule un mouvement d'argent ou un échange (remet le stock comme avant). */
function annulerMouvement_(c, a) {
  const tous = lire_('Mouvements'), m = tous.find(x => x.id === String(a.id));
  if (!m) throw new Error('Mouvement introuvable.');
  const groupe = m.groupe ? tous.filter(x => x.groupe === m.groupe) : [m];
  if (groupe.some(x => x.type === 'permis')) throw new Error('Un permis se retire depuis la fiche du chasseur.');
  const res = lire_('Ressources');
  groupe.forEach(x => {
    const r = x.ressource && res.find(y => y.id === x.ressource);
    if (r && x.quantite !== '') {
      const q = Number(x.quantite) || 0, d = x.type === 'achat' ? -q : x.type === 'vente' ? q : x.type === 'inventaire' || x.type === 'troc' ? -q : 0;
      r.stock = String(Math.max(0, (Number(r.stock) || 0) + d)); ecrire_('Ressources', r);
    }
  });
  const ct = groupe[0].contrat && lire_('Contrats').find(x => x.id === groupe[0].contrat);
  if (ct) {
    const lg = json_(ct.lignes, []);
    groupe.forEach(x => { const l = x.ressource && lg.find(y => y.ressource === x.ressource); if (l) l.livre = Math.max(0, (Number(l.livre) || 0) - Math.abs(Number(x.quantite) || 0)); });
    ct.lignes = JSON.stringify(lg); if (ct.statut === 'livre') ct.statut = 'en_cours'; ecrire_('Contrats', ct);
  }
  groupe.sort((p, q) => q._ligne - p._ligne).forEach(x => supprimer_('Mouvements', x._ligne));
  return donnees_(c);
}

// Chasseurs et permis (à vie)
function prochainNumero_() {
  const n = lire_('Chasseurs').reduce((m, x) => Math.max(m, Number(String(x.permis).replace(/\D/g, '')) || 0), 0) + 1;
  return 'P-' + String(n).padStart(4, '0');
}
function delivrerPermis_(c, a) {
  const nom = texte_(a.nom, 60);
  if (!nom) throw new Error('Indiquez le nom du chasseur.');
  if (lire_('Chasseurs').some(x => normal_(x.nom) === normal_(nom) && x.statut !== 'retire')) throw new Error(nom + ' a déjà un permis de chasse.');
  const race = race_(a.race);
  if (!race) throw new Error('Choisissez la race du chasseur.');
  const prix = a.prix === '' || a.prix == null ? Number(params_().prix_permis) || 0 : montant_(a.prix, 'Prix du permis');
  const essai = !!a.moitie && prix > 0, paye = essai ? arr2_(prix / 2) : prix;
  const ch = { id: uid_('c'), nom, race, permis: prochainNumero_(), delivre_le: maintenant_().slice(0, 10), prix: String(prix), delivre_par: c.nom, statut: essai ? 'essai' : 'valide', motif: '', note: texte_(a.note, 300), mouvement: '', paye: String(paye), fin_essai: essai ? dansJours_(DUREE_ESSAI_) : '' };
  if (paye > 0) ch.mouvement = mouvement_(c, { type: 'permis', sens: 'entree', montant: paye, tiers: nom, libelle: 'Permis de chasse ' + ch.permis + ' — ' + nom + (essai ? ' (première moitié, à l\'essai jusqu\'au ' + ch.fin_essai.split('-').reverse().join('/') + ')' : '') }).id;
  ecrire_('Chasseurs', ch);
  return Object.assign(donnees_(c), { nouveau: ch.id });
}
function modifierChasseur_(c, a) {
  const ch = lire_('Chasseurs').find(x => x.id === String(a.id));
  if (!ch) throw new Error('Chasseur introuvable.');
  const nom = texte_(a.nom, 60);
  if (!nom) throw new Error('Indiquez le nom du chasseur.');
  const race = race_(a.race) || (String(a.race) === ch.race ? ch.race : '');
  if (!race) throw new Error('Choisissez la race du chasseur.');
  Object.assign(ch, { nom, race, note: texte_(a.note, 300) });
  ecrire_('Chasseurs', ch);
  return donnees_(c);
}
/** Retirer un permis (avec motif) ou le rendre. Le prix payé reste acquis. */
function statutPermis_(c, a) {
  const ch = lire_('Chasseurs').find(x => x.id === String(a.id));
  if (!ch) throw new Error('Chasseur introuvable.');
  if (a.statut === 'retire') { ch.statut = 'retire'; ch.motif = texte_(a.motif, 200) || 'Sans motif'; }
  else {
    if (lire_('Chasseurs').some(x => x.id !== ch.id && normal_(x.nom) === normal_(ch.nom) && x.statut !== 'retire')) throw new Error(ch.nom + ' a déjà un autre permis valide.');
    ch.statut = resteAPayer_(ch) > 0 ? 'essai' : 'valide'; ch.motif = '';
  }
  ecrire_('Chasseurs', ch);
  return donnees_(c);
}
function race_(v) { const n = normal_(v); return RACES_.find(r => normal_(r) === n) || ''; }
/** Ce qu'il reste à payer sur le permis (0 si payé en entier ; « paye » vide = permis d'avant le paiement en deux fois). */
function resteAPayer_(ch) { return ch.paye === '' || ch.paye == null ? 0 : Math.max(0, arr2_((Number(ch.prix) || 0) - (Number(ch.paye) || 0))); }
/** État réel d'un permis : valide, essai (semaine en cours), expire (essai fini sans le reste payé), retire. */
function etatPermis_(ch) {
  if (ch.statut === 'retire') return 'retire';
  if (resteAPayer_(ch) <= 0) return 'valide';
  return ch.fin_essai && ch.fin_essai >= maintenant_().slice(0, 10) ? 'essai' : 'expire';
}
/** Le chasseur à l'essai paie la moitié restante : son permis devient valide à vie. */
function solderPermis_(c, a) {
  const ch = lire_('Chasseurs').find(x => x.id === String(a.id));
  if (!ch) throw new Error('Chasseur introuvable.');
  if (ch.statut === 'retire') throw new Error('Ce permis est retiré : rétablissez-le d\'abord.');
  const reste = resteAPayer_(ch);
  if (!reste) throw new Error(ch.nom + ' a déjà payé tout son permis.');
  mouvement_(c, { type: 'permis', sens: 'entree', montant: reste, tiers: ch.nom, libelle: 'Permis de chasse ' + ch.permis + ' — ' + ch.nom + ' (seconde moitié)' });
  Object.assign(ch, { paye: ch.prix, statut: 'valide', fin_essai: '' });
  ecrire_('Chasseurs', ch);
  return donnees_(c);
}

// ---------- Page publique : un commerçant vérifie qu'une personne est bien chasseur (sans compte) ----------
function verifierChasseur(q) {
  const cle = v => normal_(v).replace(/[^a-z0-9]/g, '');   // sans espaces ni ponctuation : « jza » trouve « J'zargo »
  const p = params_(), brut = texte_(q, 60), n = cle(brut), chiffres = brut.replace(/\D/g, '');
  const res = { nom: p.nom, sous_titre: p.sous_titre, resultats: [] };
  const parPermis = /^p?\s*-?\s*\d+$/i.test(brut.trim()) && chiffres;
  if (!parPermis && n.length < 3) return res;
  res.resultats = lire_('Chasseurs')
    .filter(x => parPermis ? Number(String(x.permis).replace(/\D/g, '')) === Number(chiffres) : cle(x.nom).indexOf(n) >= 0)
    .map(x => ({ nom: x.nom, race: x.race, permis: x.permis, delivre_le: x.delivre_le, etat: etatPermis_(x), fin_essai: etatPermis_(x) === 'essai' ? x.fin_essai : '' }))
    .sort((x, y) => (x.etat === 'retire') - (y.etat === 'retire') || x.nom.localeCompare(y.nom, 'fr'))
    .slice(0, 6);
  return res;
}

// Ressources de la compagnie de chasse
function enregistrerRessource_(c, a) {
  const tous = lire_('Ressources'), ex = a.id ? tous.find(x => x.id === String(a.id)) : null;
  if (a.id && !ex) throw new Error('Ressource introuvable.');
  const nom = texte_(a.nom, 60);
  if (!nom) throw new Error('Donnez un nom à la ressource.');
  if (tous.some(x => x !== ex && normal_(x.nom) === normal_(nom))) throw new Error('« ' + nom + ' » existe déjà.');
  const r = ex || { id: uid_('r'), stock: '0', actif: '1' };
  Object.assign(r, { nom, categorie: texte_(a.categorie, 40) || 'Divers', prix_achat: String(montant_(a.prix_achat || 0, 'Prix d\'achat')), prix_vente: String(montant_(a.prix_vente || 0, 'Prix de vente à la Brèche')), prix_vente_hb: String(montant_(a.prix_vente_hb || 0, 'Prix de vente hors Brèche')), seuil: String(entier_(a.seuil || 0, 0, 1000000, 'Stock minimum')), stock_max: String(entier_(a.stock_max || 0, 0, 10000000, 'Stock maximum')), note: texte_(a.note, 300) });
  if (Number(r.stock_max) && Number(r.stock_max) < Number(r.seuil)) throw new Error('Le stock maximum doit être plus grand que le stock minimum.');
  if (!ex && a.stock) r.stock = String(entier_(a.stock, 0, 10000000, 'Stock'));
  if (a.alias !== undefined) r.alias = JSON.stringify(aliasPropres_(a.alias, nom));
  ecrire_('Ressources', r);
  return donnees_(c);
}
function supprimerRessource_(c, a) {
  const r = lire_('Ressources').find(x => x.id === String(a.id));
  if (!r) throw new Error('Ressource introuvable.');
  if (lire_('Mouvements').some(m => m.ressource === r.id)) { r.actif = ''; ecrire_('Ressources', r); }   // gardée pour l'historique
  else supprimer_('Ressources', r._ligne);
  return donnees_(c);
}
/** Achat ou vente de plusieurs ressources : prix de la fiche (ou prix négocié), stock et trésorerie mis à jour. */
function echange_(c, a) {
  const sens = a.sens === 'vente' ? 'vente' : 'achat', res = lire_('Ressources');
  const lieu = sens !== 'vente' ? '' : a.lieu === 'hors' ? 'hors' : a.lieu === 'breche' ? 'breche' : '';
  if (sens === 'vente' && !lieu) throw new Error('Indiquez où la vente a lieu : à la Brèche ou hors Brèche.');
  const lignes = (Array.isArray(a.lignes) ? a.lignes : []).filter(l => l && Number(l.quantite) > 0);
  if (!lignes.length) throw new Error('Ajoutez au moins une ressource avec une quantité.');
  const cl = a.client ? lire_('Clients').find(x => x.id === String(a.client)) : null;
  if (a.client && !cl) throw new Error('Client introuvable.');
  const ct = a.contrat ? lire_('Contrats').find(x => x.id === String(a.contrat)) : null;
  if (a.contrat && (!ct || ct.client !== (cl && cl.id) || typeContrat_(ct) !== sens)) throw new Error('Contrat introuvable.');
  if (ct && ct.statut !== 'en_cours') throw new Error('Ce contrat n\'est plus en cours.');
  const lgC = ct ? json_(ct.lignes, []) : null;
  const vus = {}, faits = [];
  lignes.forEach(l => {
    let r = l.id ? res.find(x => x.id === String(l.id) && x.actif === '1') : null;
    if (!r && !l.id && l.nom) {
      // produit tapé à la main : on retrouve un produit existant (nom ou autre nom), sinon on le crée à l'achat
      const nom = texte_(l.nom, 60), n = normal_(nom);
      r = res.find(x => normal_(x.nom) === n) || res.find(x => json_(x.alias, []).some(a => normal_(a) === n));
      if (!r) {
        if (sens !== 'achat') throw new Error('« ' + nom + ' » n\'existe pas dans les ressources.');
        r = { id: uid_('r'), nom, categorie: texte_(l.categorie, 40) || 'Divers', prix_achat: '0', prix_vente: '0', prix_vente_hb: '0', stock: '0', seuil: '0', actif: '1', note: '', alias: '', _nouveau: 1 };
        res.push(r);
      } else if (r.actif !== '1') { if (sens !== 'achat') throw new Error('« ' + r.nom + ' » n\'est plus en stock.'); r.actif = '1'; }
    }
    if (!r) throw new Error('Ressource introuvable.');
    if (vus[r.id]) throw new Error('« ' + r.nom + ' » apparaît deux fois.');
    vus[r.id] = 1;
    const q = entier_(l.quantite, 1, 10000000);
    const lc = lgC && lgC.find(x => x.ressource === r.id);
    if (lgC && !lc) throw new Error('« ' + r.nom + ' » ne fait pas partie du contrat.');
    if (lc && q > (Number(lc.quantite) || 0) - (Number(lc.livre) || 0)) throw new Error('Il ne reste que ' + ((Number(lc.quantite) || 0) - (Number(lc.livre) || 0)) + ' « ' + r.nom + ' » ' + (sens === 'achat' ? 'à recevoir' : 'à livrer') + ' sur ce contrat.');
    const pu = lc ? Number(lc.prix) || 0 : l.prix === '' || l.prix == null ? (sens === 'achat' ? Number(r.prix_achat) || 0 : prixClient_(cl, r, lieu)) : montant_(l.prix, 'Prix');
    if (lc) lc.livre = (Number(lc.livre) || 0) + q;
    if (sens === 'vente' && q > (Number(r.stock) || 0)) throw new Error('Stock insuffisant pour « ' + r.nom + ' » : ' + r.stock + ' en stock.');
    if (r._nouveau) { r.prix_achat = String(pu); delete r._nouveau; }
    faits.push({ r, q, pu });
  });
  const total = arr2_(faits.reduce((t, f) => t + f.q * f.pu, 0));
  if (sens === 'achat' && a.verifierCoffre && total > solde_()) throw new Error('Le coffre ne contient que ' + solde_() + ' septimes.');
  const ch = sens === 'achat' && a.chasseur ? lire_('Chasseurs').find(x => x.id === String(a.chasseur)) : null;
  if (a.chasseur && sens === 'achat' && !ch) throw new Error('Chasseur introuvable.');
  const groupe = uid_('g'), tiers = texte_(a.tiers, 80) || (ch ? ch.nom : cl ? cl.nom : '');
  if (ct) { ct.lignes = JSON.stringify(lgC); if (lgC.every(x => (Number(x.livre) || 0) >= (Number(x.quantite) || 0))) ct.statut = 'livre'; ecrire_('Contrats', ct); }
  faits.forEach(f => {
    f.r.stock = String((Number(f.r.stock) || 0) + (sens === 'achat' ? f.q : -f.q)); ecrire_('Ressources', f.r);
    mouvement_(c, { type: sens, sens: sens === 'achat' ? 'sortie' : 'entree', montant: arr2_(f.q * f.pu), ressource: f.r.id, quantite: f.q, prix_unitaire: f.pu, tiers, chasseur: ch ? ch.id : '', client: cl ? cl.id : '', contrat: ct ? ct.id : '', libelle: (sens === 'achat' ? (ch ? 'Gibier de ' + ch.nom : ct ? 'Réception du contrat ' + ct.numero : 'Achat') : ct ? 'Livraison du contrat ' + ct.numero : 'Vente ' + (lieu === 'hors' ? 'hors Brèche' : 'à la Brèche')) + ' — ' + f.r.nom + ' × ' + f.q, groupe, lieu });
  });
  return donnees_(c);
}
// ---------- Commerce : clients réguliers et contrats ----------
/** Prix de vente pour un client : son prix spécial s'il en a un, sinon le prix du lieu moins sa remise. */
function prixClient_(cl, r, lieu) {
  const base = Number(lieu === 'hors' ? r.prix_vente_hb : r.prix_vente) || 0;
  if (!cl) return base;
  const sp = json_(cl.prix, {})[r.id];
  if (sp !== undefined && sp !== '' && sp !== null) return Number(sp) || 0;
  const rem = Number(cl.remise) || 0;
  return rem ? arr2_(base * (1 - rem / 100)) : base;
}
function enregistrerClient_(c, a) {
  const tous = lire_('Clients'), cl = a.id ? tous.find(x => x.id === String(a.id)) : { id: uid_('c') };
  if (!cl) throw new Error('Client introuvable.');
  const nom = texte_(a.nom, 60);
  if (!nom) throw new Error('Indiquez le nom du client.');
  if (tous.some(x => x.id !== cl.id && normal_(x.nom) === normal_(nom))) throw new Error('Un client porte déjà ce nom.');
  const res = lire_('Ressources'), prix = {};
  (Array.isArray(a.prix) ? a.prix : []).forEach(p => { if (p && p.id && p.prix !== '' && p.prix != null && res.some(r => r.id === String(p.id))) prix[String(p.id)] = montant_(p.prix, 'Prix spécial'); });
  const rem = Number(String(a.remise || 0).replace(',', '.'));
  if (!isFinite(rem) || rem < 0 || rem > 100) throw new Error('La remise doit être entre 0 et 100 %.');
  Object.assign(cl, { nom, genre: texte_(a.genre, 40), localite: texte_(a.localite, 60), contact: texte_(a.contact, 80), remise: String(rem), prix: JSON.stringify(prix), note: texte_(a.note, 300), actif: a.actif === false ? '' : '1' });
  ecrire_('Clients', cl);
  return donnees_(c);
}
function prochainContrat_() {
  const n = lire_('Contrats').reduce((m, x) => Math.max(m, Number(String(x.numero).replace(/\D/g, '')) || 0), 0) + 1;
  return 'C-' + String(n).padStart(4, '0');
}
/** Nouveau contrat, ou modification (on ne descend pas sous ce qui est déjà livré). */
function enregistrerContrat_(c, a) {
  const tous = lire_('Contrats'), ct = a.id ? tous.find(x => x.id === String(a.id)) : null;
  if (a.id && !ct) throw new Error('Contrat introuvable.');
  if (ct && ct.statut !== 'en_cours' && ct.statut !== 'livre') throw new Error('Ce contrat est clos.');
  const cl = lire_('Clients').find(x => x.id === String(a.client));
  if (!cl) throw new Error('Choisissez le client.');
  const type = ct ? typeContrat_(ct) : ['vente', 'achat', 'echange'].indexOf(a.type) >= 0 ? a.type : 'vente';
  if (ct && a.type && a.type !== type) throw new Error('Le type d\'un contrat ne se change pas.');
  const res = lire_('Ressources'), avant = ct ? json_(ct.lignes, []) : [], vus = {}, nouveaux = [];
  const lignes = (Array.isArray(a.lignes) ? a.lignes : []).filter(l => l && (l.ressource || l.nom) && Number(l.quantite) > 0).map(l => {
    const sensL = type === 'vente' ? 'donne' : type === 'achat' ? 'recoit' : l.sens === 'recoit' ? 'recoit' : 'donne';
    let r = l.ressource ? res.find(x => x.id === String(l.ressource)) : null;
    if (!r && !l.ressource && l.nom) {
      // produit tapé à la main : produit existant (nom ou autre nom), sinon créé s'il est à recevoir
      const nom = texte_(l.nom, 60), n = normal_(nom);
      r = res.find(x => normal_(x.nom) === n) || res.find(x => json_(x.alias, []).some(y => normal_(y) === n));
      if (!r) {
        if (sensL !== 'recoit') throw new Error('« ' + nom + ' » n\'existe pas dans les ressources.');
        r = { id: uid_('r'), nom, categorie: texte_(l.categorie, 40) || 'Divers', prix_achat: '0', prix_vente: '0', prix_vente_hb: '0', stock: '0', seuil: '0', actif: '1', note: '', alias: '' };
        res.push(r); nouveaux.push(r);
      }
    }
    if (!r) throw new Error('Ressource introuvable.');
    if (vus[r.id]) throw new Error('« ' + r.nom + ' » apparaît deux fois.');
    vus[r.id] = 1;
    const av = avant.find(x => x.ressource === r.id), livre = Number((av || {}).livre) || 0;
    if (livre && sensLigne_(type, av) !== sensL) throw new Error('« ' + r.nom + ' » a déjà circulé : on ne peut plus changer son sens.');
    const q = entier_(l.quantite, 1, 10000000);
    if (q < livre) throw new Error('Déjà ' + livre + ' « ' + r.nom + ' » ' + (sensL === 'donne' ? 'livrés' : 'reçus') + ' : la quantité ne peut pas être plus petite.');
    const defaut = sensL === 'recoit' ? Number(r.prix_achat) || 0 : prixClient_(cl, r, a.lieu === 'hors' ? 'hors' : 'breche');
    const prix = l.prix === '' || l.prix == null ? defaut : montant_(l.prix, 'Prix');
    if (nouveaux.indexOf(r) >= 0) r.prix_achat = String(prix);
    return { ressource: r.id, sens: sensL, quantite: q, prix, livre };
  });
  if (type === 'echange' && (!lignes.some(l => l.sens === 'donne') || !lignes.some(l => l.sens === 'recoit'))) throw new Error('Un échange a besoin d\'au moins une ressource donnée et une ressource reçue.');
  avant.forEach(x => { if ((Number(x.livre) || 0) > 0 && !vus[x.ressource]) throw new Error('Une ressource déjà livrée ne peut pas être retirée du contrat.'); });
  if (!lignes.length) throw new Error('Ajoutez au moins une ressource avec une quantité.');
  const ech = String(a.echeance || '');
  if (ech && !/^\d{4}-\d{2}-\d{2}$/.test(ech)) throw new Error('Échéance invalide.');
  nouveaux.forEach(r => ecrire_('Ressources', r));
  const o = ct || { id: uid_('k'), numero: prochainContrat_(), cree_le: maintenant_().slice(0, 10), par: c.nom };
  Object.assign(o, { type, client: cl.id, echeance: ech, lieu: a.lieu === 'hors' ? 'hors' : 'breche', lignes: JSON.stringify(lignes), note: texte_(a.note, 300),
    statut: lignes.every(l => l.livre >= l.quantite) ? 'livre' : 'en_cours' });
  ecrire_('Contrats', o);
  return donnees_(c);
}
function typeContrat_(ct) { return ct.type === 'achat' || ct.type === 'echange' ? ct.type : 'vente'; }
function sensLigne_(type, l) { return type === 'vente' ? 'donne' : type === 'achat' ? 'recoit' : l && l.sens === 'recoit' ? 'recoit' : 'donne'; }
/** Échange (troc) sur un contrat : on donne et on reçoit des ressources, sans argent, avec un complément éventuel. */
function echangerContrat_(c, a) {
  const ct = lire_('Contrats').find(x => x.id === String(a.id));
  if (!ct || typeContrat_(ct) !== 'echange') throw new Error('Contrat d\'échange introuvable.');
  if (ct.statut !== 'en_cours') throw new Error('Ce contrat n\'est plus en cours.');
  const cl = lire_('Clients').find(x => x.id === ct.client), res = lire_('Ressources'), lg = json_(ct.lignes, []), faits = [];
  (Array.isArray(a.lignes) ? a.lignes : []).filter(l => l && Number(l.quantite) > 0).forEach(l => {
    const lc = lg.find(x => x.ressource === String(l.id)), r = lc && res.find(x => x.id === lc.ressource);
    if (!lc || !r) throw new Error('Ressource hors du contrat.');
    const q = entier_(l.quantite, 1, 10000000), reste = (Number(lc.quantite) || 0) - (Number(lc.livre) || 0), sensL = sensLigne_('echange', lc);
    if (q > reste) throw new Error('Il ne reste que ' + reste + ' « ' + r.nom + ' » ' + (sensL === 'donne' ? 'à donner' : 'à recevoir') + '.');
    if (sensL === 'donne' && q > (Number(r.stock) || 0)) throw new Error('Stock insuffisant pour « ' + r.nom + ' » : ' + r.stock + ' en stock.');
    lc.livre = (Number(lc.livre) || 0) + q; faits.push({ r, q, sensL });
  });
  const comp = a.complement ? montant_(a.complement, 'Complément') : 0, sensC = a.sensComplement === 'sortie' ? 'sortie' : 'entree';
  if (!faits.length && !comp) throw new Error('Indiquez au moins une quantité échangée.');
  if (comp && sensC === 'sortie' && comp > solde_()) throw new Error('Le coffre ne contient que ' + solde_() + ' septimes.');
  const groupe = uid_('g'), tiers = cl ? cl.nom : '';
  faits.forEach(f => {
    f.r.stock = String((Number(f.r.stock) || 0) + (f.sensL === 'recoit' ? f.q : -f.q)); ecrire_('Ressources', f.r);
    mouvement_(c, { type: 'troc', sens: '', montant: 0, ressource: f.r.id, quantite: f.sensL === 'recoit' ? f.q : -f.q, tiers, client: ct.client, contrat: ct.id, groupe,
      libelle: 'Échange du contrat ' + ct.numero + ' — ' + (f.sensL === 'recoit' ? 'reçu' : 'donné') + ' : ' + f.r.nom + ' × ' + f.q });
  });
  if (comp) mouvement_(c, { type: 'troc', sens: sensC, montant: comp, tiers, client: ct.client, contrat: ct.id, groupe, libelle: 'Échange du contrat ' + ct.numero + ' — complément ' + (sensC === 'entree' ? 'reçu' : 'versé') });
  ct.lignes = JSON.stringify(lg);
  if (lg.every(x => (Number(x.livre) || 0) >= (Number(x.quantite) || 0))) ct.statut = 'livre';
  ecrire_('Contrats', ct);
  return donnees_(c);
}
/** Clore un contrat (le reste ne sera pas livré), l'annuler s'il n'a rien livré, ou le rouvrir. */
function statutContrat_(c, a) {
  const ct = lire_('Contrats').find(x => x.id === String(a.id));
  if (!ct) throw new Error('Contrat introuvable.');
  const lg = json_(ct.lignes, []), rien = lg.every(l => !(Number(l.livre) || 0));
  if (a.statut === 'rouvrir') ct.statut = lg.every(l => (Number(l.livre) || 0) >= (Number(l.quantite) || 0)) ? 'livre' : 'en_cours';
  else if (a.statut === 'clore') { if (ct.statut !== 'en_cours') throw new Error('Ce contrat n\'est pas en cours.'); ct.statut = rien ? 'annule' : 'clos'; }
  else throw new Error('Action inconnue.');
  ct.note = texte_(a.motif ? (ct.note ? ct.note + ' — ' : '') + 'Clos : ' + a.motif : ct.note, 300);
  ecrire_('Contrats', ct);
  return donnees_(c);
}

/** Inventaire : on note la quantité réellement comptée (sans argent). */
function inventaire_(c, a) {
  const res = lire_('Ressources'), lignes = Array.isArray(a.lignes) ? a.lignes : [];
  const groupe = uid_('g');
  let n = 0;
  lignes.forEach(l => {
    const r = res.find(x => x.id === String(l.id));
    if (!r) return;
    const q = entier_(l.stock, 0, 10000000, 'Stock'), avant = Number(r.stock) || 0;
    if (q === avant) return;
    r.stock = String(q); ecrire_('Ressources', r); n++;
    mouvement_(c, { type: 'inventaire', sens: '', montant: 0, ressource: r.id, quantite: q - avant, libelle: 'Inventaire — ' + r.nom + ' : ' + avant + ' → ' + q + (texte_(a.motif, 120) ? ' (' + texte_(a.motif, 120) + ')' : ''), groupe });
  });
  if (!n) throw new Error('Aucune quantité n\'a changé.');
  return donnees_(c);
}

/** Autres noms d'une ressource (ex. nom anglais lu sur une capture) : sans doublon, sans le nom lui-même, 30 au plus. */
function json_(v, defaut) { try { return v ? JSON.parse(v) : defaut; } catch (e) { return defaut; } }
function aliasPropres_(liste, nom) {
  const vus = {}, res = [];
  (Array.isArray(liste) ? liste : String(liste || '').split(/[,;\n]/)).forEach(x => {
    const t = texte_(x, 80), k = normal_(t);
    if (t && k !== normal_(nom) && !vus[k] && res.length < 30) { vus[k] = 1; res.push(t); }
  });
  return res;
}
/** Inventaire depuis des captures d'écran : nouveaux stocks, ressources à créer, noms lus à retenir. */
function inventaireCapture_(c, a) {
  const res = lire_('Ressources'), groupe = uid_('g'), motif = texte_(a.motif, 80);
  let n = 0;
  // noms lus choisis à la main : retenus pour reconnaître la ressource aux prochaines captures
  (Array.isArray(a.alias) ? a.alias : []).slice(0, 200).forEach(x => {
    const r = x && res.find(y => y.id === String(x.id)), lu = texte_(x && x.lu, 80);
    if (!r || !lu) return;
    const l = json_(r.alias, []);
    if (normal_(lu) === normal_(r.nom) || l.some(y => normal_(y) === normal_(lu))) return;
    l.push(lu); r.alias = JSON.stringify(aliasPropres_(l, r.nom)); ecrire_('Ressources', r);
  });
  (Array.isArray(a.lignes) ? a.lignes : []).slice(0, 500).forEach(l => {
    const q = entier_(l && l.quantite, 0, 10000000, 'Quantité');
    let r = l && l.id ? res.find(x => x.id === String(l.id)) : null;
    if (!r && l && l.nom) {
      const nom = texte_(l.nom, 60);
      if (!nom) return;
      r = res.find(x => normal_(x.nom) === normal_(nom));
      if (!r) {
        r = { id: uid_('r'), nom, categorie: texte_(l.categorie, 40) || 'Divers', prix_achat: '0', prix_vente: '0', prix_vente_hb: '0', stock: '0', seuil: '0', actif: '1', note: '', alias: '' };
        ecrire_('Ressources', r); res.push(r);
      } else if (r.actif !== '1') { r.actif = '1'; }
    }
    if (!r) return;
    const avant = Number(r.stock) || 0;
    if (q === avant) return;
    r.stock = String(q); ecrire_('Ressources', r); n++;
    mouvement_(c, { type: 'inventaire', sens: '', montant: 0, ressource: r.id, quantite: q - avant, libelle: 'Inventaire — ' + r.nom + ' : ' + avant + ' → ' + q + (motif ? ' (' + motif + ')' : ''), groupe });
  });
  return donnees_(c);
}

// Administration
function enregistrerCompte_(c, a) {
  const tous = lire_('Comptes'), ex = a.ancien ? tous.find(x => x.nom === String(a.ancien)) : null;
  const nom = texte_(a.nom, 40);
  if (!nom) throw new Error('Indiquez un nom.');
  if (tous.some(x => x !== ex && normal_(x.nom) === normal_(nom))) throw new Error('Ce nom est déjà pris.');
  const o = ex || { mdp_hash: '', mdp_sel: '' };
  if (ex && ex.nom === c.nom && (a.admin !== true || a.actif === false)) throw new Error('Vous ne pouvez pas retirer vos propres droits.');
  Object.assign(o, { nom, role: texte_(a.role, 40) || 'Garde', admin: a.admin ? '1' : '', actif: a.actif === false ? '' : '1' });
  if (a.mdp) { verifierMdp_(a.mdp); o.mdp_sel = Utilities.getUuid(); o.mdp_hash = hacher_(a.mdp, o.mdp_sel); }
  if (ex && ex.nom !== nom) { supprimer_('Comptes', ex._ligne); delete o._ligne; }
  ecrire_('Comptes', o, 'nom');
  return donnees_(c.nom === (ex && ex.nom) ? o : c);
}
function parametres_(c, a) {
  const p = { nom: texte_(a.nom, 60) || PARAMETRES_DEFAUT_.nom, sous_titre: texte_(a.sous_titre, 80), prix_permis: String(montant_(a.prix_permis || 0, 'Prix du permis')), coffre_depart: String(montant_(a.coffre_depart || 0, 'Coffre de départ')) };
  Object.keys(p).forEach(k => ecrire_('Parametres', { cle: k, valeur: p[k] }, 'cle'));
  return donnees_(c);
}
