/* Garde chasse — registre d'Enorial : trésorerie, chasseurs sous permis, ressources de la compagnie de chasse. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const S = { jeton: null, d: null, page: 'accueil', f: {} };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const n = Number(String(v == null ? '' : v).replace(',', '.').replace(/\s/g, '')); return isFinite(n) ? n : 0; };
  const fmtS = n => Math.round(num(n)).toLocaleString('fr-FR') + ' septime' + (Math.abs(Math.round(num(n))) > 1 ? 's' : '');
  const fmtN = n => Math.round(num(n)).toLocaleString('fr-FR');
  const normal = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const fmtD = s => { if (!s) return ''; const [d, h] = String(s).split(' '); const p = d.split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] + (h ? ' ' + h : '') : s; };
  const lire = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* navigation privée */ } };

  // ---------- serveur ----------
  async function api(action, args) {
    try { return await window.appelServeur('appel', [S.jeton, action, args || {}]); }
    catch (e) {
      if (/^SESSION:/.test(e.message)) { deconnecter(true); throw new Error('Votre session a expiré : reconnectez-vous.'); }
      throw e;
    }
  }
  function maj(d) { if (d && d.moi) { S.d = d; dessiner(); } }
  function toast(t, ko) { const e = $('toast'); e.textContent = t; e.className = 'on' + (ko ? ' ko' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => { e.className = ''; }, 3200); }

  // ---------- fenêtre ----------
  let fen = null;
  function fenetre(o) {
    fen = o;
    $('f-titre').textContent = o.titre; $('f-corps').innerHTML = o.html; $('f-erreur').textContent = '';
    $('fenetre').className = o.large ? 'large' : '';
    $('f-boutons').innerHTML = (o.boutons || [{ t: 'Fermer' }]).map((b, i) => '<button type="button" class="btn ' + (b.cls || '') + '" data-i="' + i + '">' + esc(b.t) + '</button>').join('');
    $('voile').hidden = false;
    if (o.ouvert) o.ouvert();
    const champ = $('f-corps').querySelector('input:not([type=checkbox]):not([readonly]), select, textarea'); if (champ) setTimeout(() => champ.focus(), 30);
  }
  function fermer() { $('voile').hidden = true; fen = null; }
  $('f-boutons').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !fen) return;
    const def = fen.boutons ? fen.boutons[b.dataset.i] : null;
    if (!def || !def.f) return fermer();
    if (def.confirmer && b.dataset.sur !== '1') { b.dataset.sur = '1'; b.textContent = def.confirmer; return; }
    $('f-erreur').textContent = ''; const tous = $('f-boutons').querySelectorAll('button'); tous.forEach(x => { x.disabled = true; });
    try { const r = await def.f(); if (r !== false) fermer(); }
    catch (err) { $('f-erreur').textContent = err.message; }
    finally { tous.forEach(x => { x.disabled = false; }); }
  });
  $('voile').addEventListener('click', e => { if (e.target === $('voile')) fermer(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('voile').hidden) fermer(); });
  const val = id => { const e = $(id); return !e ? '' : e.type === 'checkbox' ? e.checked : e.value.trim(); };
  // chaque champ dans son bloc : l'étiquette reste au-dessus de sa case, même dans une rangée
  const champ = (id, lib, v, attrs, suffixe) => '<div class="champ"><label for="' + id + '">' + lib + '</label>' + (suffixe ? '<div class="avec-suffixe">' : '') + '<input id="' + id + '" value="' + esc(v == null ? '' : v) + '" ' + (attrs || '') + '>' + (suffixe ? '<span>' + suffixe + '</span></div>' : '') + '</div>';
  const zone = (id, lib, v) => '<div class="champ"><label for="' + id + '">' + lib + '</label><textarea id="' + id + '" maxlength="300">' + esc(v || '') + '</textarea></div>';
  const liste = (id, lib, opts, v) => '<div class="champ"><label for="' + id + '">' + lib + '</label><select id="' + id + '">' + opts.map(o => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></div>';
  const caseC = (id, lib, on) => '<label class="case"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + lib + '</label>';

  // ---------- connexion ----------
  async function demarrer() {
    S.jeton = lire('gc-jeton');
    if (S.jeton) {
      try { S.d = await window.appelServeur('appel', [S.jeton, 'donnees', {}]); return ouvrirAppli(); }
      catch (e) { S.jeton = null; ecrire('gc-jeton', null); }
    }
    afficherConnexion();
  }
  async function afficherConnexion() {
    $('appli').hidden = true; $('ecran-connexion').hidden = false;
    try {
      const e = await window.appelServeur('etatConnexion', []);
      $('cx-titre').textContent = e.nom; $('cx-sous').textContent = e.sous_titre || ''; document.title = e.nom;
      $('cx-nom').innerHTML = e.comptes.map(c => '<option value="' + esc(c.nom) + '" data-mdp="' + (c.aMdp ? 1 : 0) + '">' + esc(c.nom) + ' — ' + esc(c.role) + '</option>').join('');
      const dernier = lire('gc-nom'); if (dernier) $('cx-nom').value = dernier;
      const aide = () => { const o = $('cx-nom').selectedOptions[0]; $('cx-aide').textContent = o && o.dataset.mdp === '0' ? 'Première connexion : choisissez votre mot de passe (4 caractères au moins).' : ''; };
      $('cx-nom').onchange = aide; aide();
      setTimeout(() => $('cx-mdp').focus(), 50);
    } catch (err) { $('cx-erreur').textContent = err.message; }
  }
  $('cx-form').addEventListener('submit', async e => {
    e.preventDefault(); $('cx-erreur').textContent = ''; $('cx-ok').disabled = true;
    try {
      const r = await window.appelServeur('connexion', [$('cx-nom').value, $('cx-mdp').value]);
      S.jeton = r.jeton; S.d = r.donnees; ecrire('gc-jeton', r.jeton); ecrire('gc-nom', $('cx-nom').value); $('cx-mdp').value = '';
      ouvrirAppli(); toast(r.premiere ? 'Bienvenue ! Votre mot de passe est enregistré.' : 'Bienvenue, ' + S.d.moi.nom + '.');
    } catch (err) { $('cx-erreur').textContent = err.message; }
    finally { $('cx-ok').disabled = false; }
  });
  function deconnecter(silence) {
    if (S.jeton && !silence) window.appelServeur('deconnexion', [S.jeton]).catch(() => {});
    S.jeton = null; S.d = null; ecrire('gc-jeton', null); fermer(); afficherConnexion();
  }
  function ouvrirAppli() {
    $('ecran-connexion').hidden = true; $('appli').hidden = false;
    const h = location.hash.slice(1); if (PAGES.some(p => p[0] === h)) S.page = h;
    dessiner();
  }

  // ---------- pages ----------
  const PAGES = [['accueil', 'Accueil'], ['tresorerie', 'Trésorerie'], ['chasseurs', 'Chasseurs'], ['ressources', 'Ressources'], ['commerce', 'Commerce'], ['comptes', 'Comptes', true]];
  const R = {};
  function dessiner() {
    const d = S.d; if (!d) return;
    $('titre-appli').textContent = d.params.nom; $('sous-appli').textContent = d.params.sous_titre || ''; document.title = d.params.nom;
    $('moi-nom').textContent = d.moi.nom;
    const pages = PAGES.filter(p => !p[2] || d.moi.admin);
    if (!pages.some(p => p[0] === S.page)) S.page = 'accueil';
    $('onglets').innerHTML = pages.map(p => '<button data-page="' + p[0] + '" class="' + (p[0] === S.page ? 'on' : '') + '">' + p[1] + '</button>').join('');
    R[S.page]();
  }
  $('onglets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.page = b.dataset.page; history.replaceState(null, '', '#' + S.page); dessiner(); window.scrollTo(0, 0); });
  const entete = (t, p, actions) => '<div class="entete"><div><h1>' + t + '</h1>' + (p ? '<p>' + p + '</p>' : '') + '</div>' + (actions ? '<div class="actions">' + actions + '</div>' : '') + '</div>';
  const vide = t => '<p class="vide">' + t + '</p>';
  const res = id => (S.d.ressources || []).find(r => r.id === id);
  const signe = m => (m.sens === 'entree' ? 1 : m.sens === 'sortie' ? -1 : 0) * m.montant;
  const TYPES = { recette: 'Recette', depense: 'Dépense', permis: 'Permis', achat: 'Achat', vente: 'Vente', ajustement: 'Ajustement', inventaire: 'Inventaire' };
  const ilya = jours => { const d = new Date(); d.setDate(d.getDate() - jours); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ligneMvt = (m, admin) => {
    const r = m.ressource ? res(m.ressource) : null;
    return '<tr><td class="meta">' + esc(fmtD(m.date)) + '</td><td>' + esc(TYPES[m.type] || m.type) + '</td><td>' + esc(m.libelle) + (m.tiers && m.type !== 'permis' ? ' <span class="meta">· ' + esc(m.tiers) + '</span>' : '') + (r && m.prix_unitaire !== '' && m.type !== 'inventaire' ? ' <span class="meta">(' + esc(fmtS(m.prix_unitaire)) + ' l\'unité)</span>' : '') + '</td>' +
      '<td class="num">' + (m.sens ? '<span class="' + (m.sens === 'entree' ? 'plus' : 'moins') + '">' + (m.sens === 'entree' ? '+ ' : '− ') + esc(fmtS(m.montant)) + '</span>' : '<span class="meta">—</span>') + '</td><td class="meta">' + esc(m.par) + '</td>' +
      (admin ? '<td class="act">' + (m.type !== 'permis' ? '<button class="btn petit danger" data-act="annuler" data-id="' + esc(m.id) + '" title="Annuler ce mouvement">Annuler</button>' : '') + '</td>' : '') + '</tr>';
  };
  const tableMvt = (l, admin) => '<div class="defile"><table class="mvt"><thead><tr><th>Date</th><th>Type</th><th>Détail</th><th class="num">Montant</th><th>Par</th>' + (admin ? '<th></th>' : '') + '</tr></thead><tbody>' + l.map(m => ligneMvt(m, admin)).join('') + '</tbody></table></div>';

  R.accueil = () => {
    const d = S.d, valides = d.chasseurs.filter(c => c.statut !== 'retire'), actives = d.ressources.filter(r => r.actif === '1');
    const sem = ilya(7), m7 = d.mouvements.filter(m => m.date >= sem);
    const bas = actives.filter(r => r.seuil > 0 && r.stock <= r.seuil);
    const valeur = actives.reduce((t, r) => t + r.stock * r.prix_vente, 0);
    $('page').innerHTML = entete('Bonjour, ' + esc(d.moi.nom), 'Le point sur la trésorerie, les permis et les ressources de la compagnie de chasse.',
      '<button class="btn plein" data-act="permis">+ Délivrer un permis</button><button class="btn" data-act="echange" data-v="achat">Acheter</button><button class="btn" data-act="echange" data-v="vente">Vendre</button>') +
      '<div class="chiffres"><div class="chiffre coffre"><b>' + esc(fmtS(d.solde)) + '</b><small>dans le coffre</small></div>' +
      '<div class="chiffre"><b>' + valides.length + '</b><small>chasseur' + (valides.length > 1 ? 's' : '') + ' sous permis</small></div>' +
      '<div class="chiffre"><b>' + esc(fmtS(m7.reduce((t, m) => t + signe(m), 0))) + '</b><small>de solde sur les 7 derniers jours</small></div>' +
      '<div class="chiffre"><b>' + esc(fmtS(valeur)) + '</b><small>de ressources en stock (prix de la Brèche)</small></div>' +
      ((d.contrats || []).some(k => k.statut === 'en_cours') ? '<div class="chiffre"><b>' + d.contrats.filter(k => k.statut === 'en_cours').length + '</b><small><a href="#commerce" data-act="aller" data-v="commerce">contrat(s) à livrer</a>' + (d.contrats.some(k => k.statut === 'en_cours' && k.echeance && k.echeance < ilya(0)) ? ' — <span class="moins">en retard !</span>' : '') + '</small></div>' : '') +
      (bas.length ? '<div class="chiffre alerte"><b>' + bas.length + '</b><small>ressource' + (bas.length > 1 ? 's' : '') + ' sous le seuil : ' + esc(bas.map(r => r.nom).join(', ')) + '</small></div>' : '') + '</div>' +
      '<div class="deux"><section class="bloc"><h2>Derniers mouvements <small><a href="#tresorerie" data-act="aller" data-v="tresorerie">Toute la trésorerie</a></small></h2>' + (d.mouvements.length ? tableMvt(d.mouvements.slice(0, 8), false) : vide('Aucun mouvement pour l\'instant.')) + '</section>' +
      '<section class="bloc"><h2>Derniers permis <small><a href="#chasseurs" data-act="aller" data-v="chasseurs">Tous les chasseurs</a></small></h2>' + (d.chasseurs.length ? '<div class="defile"><table><tbody>' + d.chasseurs.slice().sort((a, b) => b.permis.localeCompare(a.permis)).slice(0, 8).map(c => '<tr><td><span class="num-permis">' + esc(c.permis) + '</span></td><td><b>' + esc(c.nom) + '</b>' + (c.race ? ' <span class="meta">' + esc(c.race) + '</span>' : '') + '</td><td class="meta">' + esc(fmtD(c.delivre_le)) + '</td></tr>').join('') + '</tbody></table></div>' : vide('Aucun permis délivré.')) + '</section></div>';
  };

  R.tresorerie = () => {
    const d = S.d, admin = d.moi.admin, q = normal(S.f.tq || ''), t = S.f.tt || '';
    const l = d.mouvements.filter(m => m.sens || t === 'inventaire').filter(m => (!t || m.type === t) && (!q || normal(m.libelle + ' ' + m.tiers + ' ' + m.par).indexOf(q) >= 0));
    const ent = l.reduce((s, m) => s + (m.sens === 'entree' ? m.montant : 0), 0), sor = l.reduce((s, m) => s + (m.sens === 'sortie' ? m.montant : 0), 0);
    const types = ['', 'recette', 'depense', 'permis', 'achat', 'vente', 'ajustement', 'inventaire'];
    $('page').innerHTML = entete('Trésorerie', 'Chaque entrée et chaque sortie du coffre. Permis, achats et ventes s\'y inscrivent tout seuls.',
      '<button class="btn vert" data-act="op" data-v="entree">+ Recette</button><button class="btn cuir" data-act="op" data-v="sortie">− Dépense</button>' + (admin ? '<button class="btn" data-act="coffre">Ajuster le coffre</button>' : '')) +
      '<div class="chiffres"><div class="chiffre coffre"><b>' + esc(fmtS(d.solde)) + '</b><small>dans le coffre</small></div><div class="chiffre"><b class="plus">+ ' + esc(fmtS(ent)) + '</b><small>entrées (selon le filtre)</small></div><div class="chiffre"><b class="moins">− ' + esc(fmtS(sor)) + '</b><small>sorties (selon le filtre)</small></div></div>' +
      '<div class="filtres">' + types.map(x => '<button data-act="filtre" data-k="tt" data-v="' + x + '" class="' + (x === t ? 'on' : '') + '">' + (x ? TYPES[x] : 'Tout') + '</button>').join('') + '</div>' +
      '<section class="bloc"><h2>Registre <small>' + l.length + ' ligne' + (l.length > 1 ? 's' : '') + '</small></h2><div style="padding:0 16px 10px"><input id="tq" type="search" placeholder="Chercher un motif, un nom…" value="' + esc(S.f.tq || '') + '"></div>' + (l.length ? tableMvt(l, admin) : vide('Aucun mouvement.')) + '</section>';
    brancherRecherche('tq');
  };

  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const moisCourant = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const decaleMois = (m, n) => { const [a, b] = m.split('-').map(Number), d = new Date(a, b - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const nomMois = m => { const [a, b] = m.split('-').map(Number); return MOIS[b - 1] + ' ' + a; };
  /** Ce que chaque chasseur a rapporté dans le mois (gibier racheté par la compagnie) : valeur payée et pièces. */
  function rapports(mois) {
    const par = {}, ch = S.d.chasseurs, parNom = {};
    ch.forEach(c => { parNom[normal(c.nom)] = c.id; });
    S.d.mouvements.forEach(m => {
      if (m.type !== 'achat' || String(m.date).slice(0, 7) !== mois) return;
      const id = m.chasseur || parNom[normal(m.tiers)]; if (!id) return;
      const x = par[id] || (par[id] = { id, valeur: 0, pieces: 0, res: {} });
      x.valeur += m.montant; x.pieces += num(m.quantite); if (m.ressource) x.res[m.ressource] = (x.res[m.ressource] || 0) + num(m.quantite);
    });
    return Object.values(par).map(x => Object.assign(x, { c: ch.find(c => c.id === x.id) })).filter(x => x.c).sort((a, b) => b.valeur - a.valeur || b.pieces - a.pieces);
  }
  function tableauHonneur() {
    const mois = S.f.hm || moisCourant(), l = rapports(mois), haut = l.slice(0, 3), reste = l.slice(3);
    const detail = x => Object.keys(x.res).map(id => { const r = res(id); return r ? fmtN(x.res[id]) + ' ' + r.nom : ''; }).filter(Boolean).slice(0, 3).join(' · ');
    const place = (x, i) => '<div class="podium-p p' + (i + 1) + '"><span class="rang-n">' + ['I', 'II', 'III'][i] + '</span><b>' + esc(x.c.nom) + '</b><span class="pv">' + esc(fmtS(x.valeur)) + '</span><small>' + fmtN(x.pieces) + ' pièce' + (x.pieces > 1 ? 's' : '') + '</small><small class="det">' + esc(detail(x)) + '</small></div>';
    const ordre = haut.length === 3 ? [1, 0, 2] : haut.length === 2 ? [1, 0] : [0];
    return '<section class="bloc honneur"><h2>Tableau d\'honneur des chasseurs <span class="mois-nav"><button class="btn petit" data-act="hm" data-v="-1" aria-label="Mois précédent">‹</button><b>' + esc(nomMois(mois)) + '</b><button class="btn petit" data-act="hm" data-v="1" aria-label="Mois suivant"' + (mois >= moisCourant() ? ' disabled' : '') + '>›</button></span></h2>' +
      (l.length ? '<div class="podium">' + ordre.filter(i => haut[i]).map(i => place(haut[i], i)).join('') + '</div>' +
        (reste.length ? '<div class="defile"><table><tbody>' + reste.map((x, i) => '<tr><td class="num meta">' + (i + 4) + '</td><td><b>' + esc(x.c.nom) + '</b> <span class="meta">' + esc(detail(x)) + '</span></td><td class="num">' + fmtN(x.pieces) + ' pièces</td><td class="num"><b>' + esc(fmtS(x.valeur)) + '</b></td></tr>').join('') + '</tbody></table></div>' : '') +
        '<p class="aide" style="padding:0 18px 14px">Classement selon la valeur du gibier racheté par la compagnie ce mois-là (Ressources → Acheter → « Gibier rapporté par un chasseur »).</p>'
        : '<p class="vide">Aucun gibier racheté aux chasseurs en ' + esc(nomMois(mois)) + '. Lors d\'un achat, choisissez le chasseur qui rapporte son gibier.</p>') + '</section>';
  }
  R.chasseurs = () => {
    const d = S.d, admin = d.moi.admin, q = normal(S.f.cq || ''), f = S.f.cf || 'valide';
    const l = d.chasseurs.filter(c => (f === 'tous' || (f === 'retire' ? c.statut === 'retire' : c.statut !== 'retire')) && (!q || normal(c.nom + ' ' + c.race + ' ' + c.permis + ' ' + c.note).indexOf(q) >= 0)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const valides = d.chasseurs.filter(c => c.statut !== 'retire');
    $('page').innerHTML = entete('Chasseurs sous permis', 'Le permis de chasse est délivré à vie. Son prix (' + esc(fmtS(d.params.prix_permis)) + ' par défaut) entre dans le coffre.',
      '<button class="btn plein" data-act="permis">+ Délivrer un permis</button>') +
      '<div class="chiffres"><div class="chiffre"><b>' + valides.length + '</b><small>permis valides</small></div><div class="chiffre"><b>' + esc(fmtS(d.chasseurs.reduce((t, c) => t + num(c.prix), 0))) + '</b><small>encaissés pour les permis</small></div>' + (d.chasseurs.length - valides.length ? '<div class="chiffre"><b>' + (d.chasseurs.length - valides.length) + '</b><small>permis retirés</small></div>' : '') + '</div>' +
      tableauHonneur() +
      '<div class="filtres">' + [['valide', 'Valides'], ['retire', 'Retirés'], ['tous', 'Tous']].map(x => '<button data-act="filtre" data-k="cf" data-v="' + x[0] + '" class="' + (x[0] === f ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div>' +
      '<section class="bloc"><div style="padding:12px 16px 10px"><input id="cq" type="search" placeholder="Chercher un chasseur, un n° de permis…" value="' + esc(S.f.cq || '') + '"></div>' +
      (l.length ? '<div class="defile"><table><thead><tr><th>Permis</th><th>Chasseur</th><th>Délivré le</th><th>Par</th><th class="num">Payé</th><th>Statut</th><th></th></tr></thead><tbody>' + l.map(c =>
        '<tr' + (c.statut === 'retire' ? ' class="eteint"' : '') + '><td><span class="num-permis">' + esc(c.permis) + '</span></td><td><b>' + esc(c.nom) + '</b>' + (c.race ? ' <span class="meta">' + esc(c.race) + '</span>' : '') + (c.note ? '<br><span class="meta">' + esc(c.note) + '</span>' : '') + '</td>' +
        '<td>' + esc(fmtD(c.delivre_le)) + '</td><td class="meta">' + esc(c.delivre_par) + '</td><td class="num">' + esc(fmtS(c.prix)) + '</td>' +
        '<td>' + (c.statut === 'retire' ? '<span class="pastille retire" title="' + esc(c.motif) + '">Retiré</span><br><span class="meta">' + esc(c.motif) + '</span>' : '<span class="pastille ok">Valide à vie</span>') + '</td>' +
        '<td class="act">' + (c.statut !== 'retire' ? '<button class="btn petit" data-act="gibier" data-id="' + esc(c.id) + '" title="Racheter son gibier">Gibier</button> ' : '') + '<button class="btn petit" data-act="voirPermis" data-id="' + esc(c.id) + '">Permis</button> <button class="btn petit" data-act="chasseur" data-id="' + esc(c.id) + '">Modifier</button>' + (admin ? ' <button class="btn petit' + (c.statut === 'retire' ? '' : ' danger') + '" data-act="statut" data-id="' + esc(c.id) + '">' + (c.statut === 'retire' ? 'Rétablir' : 'Retirer') + '</button>' : '') + '</td></tr>').join('') + '</tbody></table></div>'
        : vide(d.chasseurs.length ? 'Aucun chasseur ne correspond.' : 'Aucun permis délivré. Cliquez sur « + Délivrer un permis ».')) + '</section>';
    brancherRecherche('cq');
  };

  R.ressources = () => {
    const d = S.d, admin = d.moi.admin, q = normal(S.f.rq || ''), tout = d.ressources.filter(r => r.actif === '1');
    const l = tout.filter(r => !q || normal(r.nom + ' ' + r.categorie).indexOf(q) >= 0);
    const cats = [...new Set(l.map(r => r.categorie || 'Divers'))].sort((a, b) => a.localeCompare(b, 'fr'));
    const valeur = tout.reduce((t, r) => t + r.stock * r.prix_vente, 0), cout = tout.reduce((t, r) => t + r.stock * r.prix_achat, 0);
    const sansPrix = tout.filter(r => !r.prix_achat || !r.prix_vente || !r.prix_vente_hb).length;
    $('page').innerHTML = entete('Ressources de la compagnie', 'Ce que la compagnie de chasse achète et revend. Chaque ressource a un prix d\'achat et deux prix de vente : à la Brèche et hors Brèche.',
      '<button class="btn cuir" data-act="echange" data-v="achat">Acheter</button><button class="btn vert" data-act="echange" data-v="vente">Vendre</button><button class="btn" data-act="inventaire">Inventaire</button><button class="btn" data-act="capture">📷 Depuis une capture</button><button class="btn plein" data-act="ressource">+ Ressource</button>') +
      '<div class="chiffres"><div class="chiffre"><b>' + fmtN(tout.reduce((t, r) => t + r.stock, 0)) + '</b><small>pièces en stock (' + tout.length + ' ressources)</small></div><div class="chiffre"><b>' + esc(fmtS(valeur)) + '</b><small>valeur du stock (vente à la Brèche)</small></div><div class="chiffre"><b>' + esc(fmtS(tout.reduce((t, r) => t + r.stock * r.prix_vente_hb, 0))) + '</b><small>valeur du stock (vente hors Brèche)</small></div>' + (sansPrix ? '<div class="chiffre alerte"><b>' + sansPrix + '</b><small>ressource(s) avec un prix manquant</small></div>' : '') + '</div>' +
      '<section class="bloc"><div style="padding:12px 16px 10px"><input id="rq" type="search" placeholder="Chercher une ressource…" value="' + esc(S.f.rq || '') + '"></div>' +
      (l.length ? '<div class="defile"><table><thead><tr><th>Ressource</th><th class="num">Stock</th><th class="num">Prix d\'achat</th><th class="num">Vente Brèche</th><th class="num">Vente hors Brèche</th><th class="num">Valeur du stock<br><small>(Brèche)</small></th><th></th></tr></thead><tbody>' +
        cats.map(c => { const lc = l.filter(r => (r.categorie || 'Divers') === c).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
          const px = (v, a) => v ? esc(fmtS(v)) + (a && v !== a ? '<br><small class="' + (v > a ? 'plus' : 'moins') + '">' + (v > a ? '+' : '') + fmtN(v - a) + ' / pièce</small>' : '') : '<span class="meta">—</span>';
          return '<tr class="cat"><td colspan="7">' + esc(c) + ' <small>' + lc.length + '</small></td></tr>' + lc.map(r => '<tr><td><b>' + esc(r.nom) + '</b>' + (r.seuil > 0 && r.stock <= r.seuil ? ' <span class="pastille bas">stock bas</span>' : '') + (r.note ? '<br><span class="meta">' + esc(r.note) + '</span>' : '') + '</td>' +
            '<td class="num"><b>' + fmtN(r.stock) + '</b></td><td class="num">' + (r.prix_achat ? esc(fmtS(r.prix_achat)) : '<span class="meta">—</span>') + '</td><td class="num">' + px(r.prix_vente, r.prix_achat) + '</td>' +
            '<td class="num">' + px(r.prix_vente_hb, r.prix_achat) + '</td><td class="num">' + esc(fmtS(r.stock * r.prix_vente)) + '</td>' +
            '<td class="act"><button class="btn petit" data-act="ressource" data-id="' + esc(r.id) + '">Modifier</button></td></tr>').join(''); }).join('') + '</tbody></table></div>'
        : vide(tout.length ? 'Aucune ressource ne correspond.' : 'Aucune ressource. Ajoutez-en avec « + Ressource ».')) + '</section>';
    brancherRecherche('rq');
  };

  // ---------- Commerce ----------
  const clientDe = id => id ? (S.d.clients || []).find(c => c.id === id) : null;
  const clientsActifs = () => (S.d.clients || []).filter(c => c.actif === '1').sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  /** Prix de vente pour un client : son prix spécial, sinon le prix du lieu moins sa remise (comme le serveur). */
  function prixClient(c, r, lieu) {
    const base = lieu === 'hors' ? r.prix_vente_hb : r.prix_vente;
    if (!c) return base;
    if (c.prix[r.id] !== undefined) return num(c.prix[r.id]);
    return c.remise ? Math.round(base * (1 - c.remise / 100)) : base;
  }
  const achatsDe = c => S.d.mouvements.filter(m => m.type === 'vente' && (m.client ? m.client === c.id : normal(m.tiers) === normal(c.nom)));
  const resteL = l => Math.max(0, l.quantite - (l.livre || 0));
  const STATUTS_CT = { en_cours: ['En cours', 'ok'], livre: ['Livré', 'ok'], clos: ['Clos', 'retire'], annule: ['Annulé', 'retire'] };
  const aujourdhui = () => ilya(0);
  function carteContrat(k) {
    const c = clientDe(k.client), tot = k.lignes.reduce((t, l) => t + l.quantite, 0), liv = k.lignes.reduce((t, l) => t + Math.min(l.livre || 0, l.quantite), 0);
    const reste = k.lignes.reduce((t, l) => t + resteL(l) * l.prix, 0), retard = k.statut === 'en_cours' && k.echeance && k.echeance < aujourdhui();
    const pret = k.statut === 'en_cours' && k.lignes.some(l => resteL(l) && (res(l.ressource) || {}).stock > 0);
    return '<article class="contrat' + (k.statut !== 'en_cours' ? ' fini' : '') + (retard ? ' retard' : '') + '"><header><div><span class="num-permis">' + esc(k.numero) + '</span> <b>' + esc(c ? c.nom : 'Client supprimé') + '</b>' +
      '<div class="meta">Passé le ' + esc(fmtD(k.cree_le)) + (k.echeance ? ' · à livrer pour le <span class="' + (retard ? 'moins' : '') + '">' + esc(fmtD(k.echeance)) + (retard ? ' (en retard)' : '') + '</span>' : '') + ' · ' + (k.lieu === 'hors' ? 'hors Brèche' : 'à la Brèche') + '</div></div>' +
      '<span class="pastille ' + STATUTS_CT[k.statut][1] + '">' + STATUTS_CT[k.statut][0] + '</span></header>' +
      '<div class="jauge" title="' + liv + ' / ' + tot + ' pièces livrées"><i style="width:' + (tot ? Math.round(100 * liv / tot) : 0) + '%"></i></div>' +
      '<table class="ct-lignes"><tbody>' + k.lignes.map(l => { const r = res(l.ressource), rs = resteL(l);
        return '<tr><td>' + esc(r ? r.nom : '?') + '<small>' + esc(fmtS(l.prix)) + ' la pièce</small></td><td class="num">' + fmtN(Math.min(l.livre || 0, l.quantite)) + ' / ' + fmtN(l.quantite) + '</td><td class="num">' + (rs ? '<b>reste ' + fmtN(rs) + '</b>' + (k.statut === 'en_cours' && r ? '<br><span class="meta">' + fmtN(r.stock) + ' en stock</span>' : '') : '<span class="plus">✓ livré</span>') + '</td></tr>'; }).join('') + '</tbody></table>' +
      (k.note ? '<p class="meta ct-note">' + esc(k.note) + '</p>' : '') +
      '<footer><span>' + (k.statut === 'en_cours' ? 'Reste à encaisser : <b>' + esc(fmtS(reste)) + '</b>' : 'Contrat ' + STATUTS_CT[k.statut][0].toLowerCase()) + '</span><span class="act">' +
      (k.statut === 'en_cours' ? '<button class="btn petit vert" data-act="livrer" data-id="' + esc(k.id) + '"' + (pret ? '' : ' disabled title="Rien en stock à livrer"') + '>Livrer</button><button class="btn petit" data-act="contrat" data-id="' + esc(k.id) + '">Modifier</button><button class="btn petit danger" data-act="clore" data-id="' + esc(k.id) + '">Clore</button>'
        : '<button class="btn petit" data-act="rouvrir" data-id="' + esc(k.id) + '">Rouvrir</button>') + '</span></footer></article>';
  }
  R.commerce = () => {
    const d = S.d, f = S.f.kf || 'en_cours', mois = moisCourant();
    const ks = (d.contrats || []).filter(k => f === 'tous' || (f === 'finis' ? k.statut !== 'en_cours' : k.statut === 'en_cours'))
      .sort((a, b) => (a.statut === 'en_cours' ? 0 : 1) - (b.statut === 'en_cours' ? 0 : 1) || (a.echeance || '9999').localeCompare(b.echeance || '9999') || b.numero.localeCompare(a.numero));
    const enCours = (d.contrats || []).filter(k => k.statut === 'en_cours');
    const piecesRestantes = enCours.reduce((t, k) => t + k.lignes.reduce((u, l) => u + resteL(l), 0), 0);
    const valeurRestante = enCours.reduce((t, k) => t + k.lignes.reduce((u, l) => u + resteL(l) * l.prix, 0), 0);
    const cl = (d.clients || []).slice().sort((a, b) => (b.actif === '1') - (a.actif === '1') || a.nom.localeCompare(b.nom, 'fr'));
    const ventesMois = d.mouvements.filter(m => m.type === 'vente' && m.client && String(m.date).slice(0, 7) === mois).reduce((t, m) => t + m.montant, 0);
    // ce qu'il faut encore livrer, toutes commandes confondues, face au stock
    const besoin = {}; enCours.forEach(k => k.lignes.forEach(l => { if (resteL(l)) besoin[l.ressource] = (besoin[l.ressource] || 0) + resteL(l); }));
    const manques = Object.keys(besoin).map(id => ({ r: res(id), n: besoin[id] })).filter(x => x.r && x.r.stock < x.n);
    $('page').innerHTML = entete('Commerce', 'Les clients réguliers de la compagnie (Châtellerie, tavernes, boucherie…), leurs prix spéciaux et les contrats à livrer.',
      '<button class="btn vert" data-act="echange" data-v="vente">Vendre</button><button class="btn" data-act="client">+ Client</button><button class="btn plein" data-act="contrat">+ Contrat</button>') +
      '<div class="chiffres"><div class="chiffre"><b>' + enCours.length + '</b><small>contrat' + (enCours.length > 1 ? 's' : '') + ' en cours</small></div>' +
      '<div class="chiffre"><b>' + fmtN(piecesRestantes) + '</b><small>pièces encore à livrer</small></div>' +
      '<div class="chiffre"><b>' + esc(fmtS(valeurRestante)) + '</b><small>à encaisser à la livraison</small></div>' +
      '<div class="chiffre"><b>' + esc(fmtS(ventesMois)) + '</b><small>vendus aux clients en ' + esc(nomMois(mois)) + '</small></div>' +
      (manques.length ? '<div class="chiffre alerte"><b>' + manques.length + '</b><small>à trouver pour les contrats : ' + esc(manques.map(x => x.r.nom + ' (manque ' + fmtN(x.n - x.r.stock) + ')').join(', ')) + '</small></div>' : '') + '</div>' +
      '<section class="bloc"><h2>Contrats <span class="filtres en-titre">' + [['en_cours', 'En cours'], ['finis', 'Terminés'], ['tous', 'Tous']].map(x => '<button data-act="filtre" data-k="kf" data-v="' + x[0] + '" class="' + (x[0] === f ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</span></h2>' +
      (ks.length ? '<div class="contrats">' + ks.map(carteContrat).join('') + '</div>' : vide(f === 'en_cours' ? 'Aucun contrat en cours. Quand un client commande (ex. : 20 peaux de loup), créez un contrat avec « + Contrat » : l\'appli suivra ce qui reste à livrer.' : 'Aucun contrat.')) + '</section>' +
      '<section class="bloc"><h2>Clients réguliers <small>' + cl.filter(c => c.actif === '1').length + '</small></h2>' +
      (cl.length ? '<div class="defile"><table><thead><tr><th>Client</th><th>Prix</th><th class="num">Ce mois-ci</th><th class="num">Depuis le début</th><th>Dernier achat</th><th class="num">Contrats en cours</th><th></th></tr></thead><tbody>' +
        cl.map(c => { const a = achatsDe(c), m = a.filter(x => String(x.date).slice(0, 7) === mois), n = Object.keys(c.prix).length, kc = enCours.filter(k => k.client === c.id).length;
          return '<tr' + (c.actif === '1' ? '' : ' class="eteint"') + '><td><b>' + esc(c.nom) + '</b>' + (c.genre ? ' <span class="meta">' + esc(c.genre) + '</span>' : '') + (c.actif === '1' ? '' : ' <span class="meta">(inactif)</span>') + (c.contact ? '<br><span class="meta">' + esc(c.contact) + '</span>' : '') + '</td>' +
            '<td>' + (n ? n + ' prix spécia' + (n > 1 ? 'ux' : 'l') : '') + (n && c.remise ? '<br>' : '') + (c.remise ? '−' + c.remise + ' %' + (n ? ' sur le reste' : '') : '') + (!n && !c.remise ? '<span class="meta">prix normaux</span>' : '') + '</td>' +
            '<td class="num">' + esc(fmtS(m.reduce((t, x) => t + x.montant, 0))) + '</td><td class="num"><b>' + esc(fmtS(a.reduce((t, x) => t + x.montant, 0))) + '</b></td><td class="meta">' + (a[0] ? esc(fmtD(a[0].date.slice(0, 10))) : '—') + '</td><td class="num">' + (kc || '<span class="meta">—</span>') + '</td>' +
            '<td class="act">' + (c.actif === '1' ? '<button class="btn petit vert" data-act="vendreA" data-id="' + esc(c.id) + '">Vendre</button> ' : '') + '<button class="btn petit" data-act="ficheClient" data-id="' + esc(c.id) + '">Fiche</button> <button class="btn petit" data-act="client" data-id="' + esc(c.id) + '">Modifier</button></td></tr>'; }).join('') + '</tbody></table></div>'
        : vide('Aucun client régulier. Ajoutez la Châtellerie, les tavernes, la boucherie… avec « + Client », et donnez-leur des prix spéciaux si besoin.')) + '</section>';
  };

  R.comptes = () => {
    const d = S.d;
    $('page').innerHTML = entete('Comptes et réglages', 'Qui peut se connecter au registre. L\'administrateur gère les comptes, les réglages, annule des mouvements et retire des permis.',
      '<button class="btn plein" data-act="compte">+ Ajouter un compte</button><button class="btn" data-act="reglages">Réglages</button>') +
      '<section class="bloc"><div class="defile"><table><thead><tr><th>Nom</th><th>Rôle</th><th>Droits</th><th>Mot de passe</th><th></th></tr></thead><tbody>' +
      d.comptes.slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(c => '<tr' + (c.actif === '1' ? '' : ' class="eteint"') + '><td><b>' + esc(c.nom) + '</b>' + (c.actif === '1' ? '' : ' <span class="meta">(désactivé)</span>') + '</td><td>' + esc(c.role) + '</td><td>' + (c.admin === '1' ? '<span class="pastille ok">Administrateur</span>' : 'Garde') + '</td><td>' + (c.aMdp ? '✓ défini' : '<span class="moins">à définir</span>') + '</td>' +
        '<td class="act"><button class="btn petit" data-act="compte" data-id="' + esc(c.nom) + '">Modifier</button></td></tr>').join('') + '</tbody></table></div></section>' +
      '<section class="bloc"><h2>Réglages</h2><div style="padding:0 16px 16px"><p class="meta">Nom : <b>' + esc(d.params.nom) + '</b> · Prix du permis : <b>' + esc(fmtS(d.params.prix_permis)) + '</b> · Coffre au départ : <b>' + esc(fmtS(d.params.coffre_depart)) + '</b></p></div></section>';
  };

  function brancherRecherche(id) {
    const e = $(id); if (!e) return;
    e.addEventListener('input', () => { S.f[id] = e.value; const p = e.selectionStart; dessiner(); const n = $(id); if (n) { n.focus(); n.setSelectionRange(p, p); } });
  }

  // ---------- fenêtres ----------
  function ouvrirOperation(sens) {
    fenetre({ titre: sens === 'entree' ? 'Nouvelle recette' : 'Nouvelle dépense', html:
      '<div class="rang">' + champ('op-m', 'Montant (septimes)', '', 'type="number" min="1" step="1" inputmode="numeric"') + champ('op-t', sens === 'entree' ? 'Reçu de (facultatif)' : 'Payé à (facultatif)', '', 'maxlength="80"') + '</div>' +
      champ('op-l', 'Motif', '', 'maxlength="120" placeholder="' + (sens === 'entree' ? 'Ex. : prime de la Châtellerie' : 'Ex. : réparation de la cabane') + '"'),
      boutons: [{ t: 'Annuler' }, { t: 'Enregistrer', cls: sens === 'entree' ? 'vert' : 'cuir', f: async () => { maj(await api('operation', { sens, montant: val('op-m'), tiers: val('op-t'), libelle: val('op-l') })); toast(sens === 'entree' ? 'Recette enregistrée.' : 'Dépense enregistrée.'); } }] });
  }
  function ouvrirCoffre() {
    fenetre({ titre: 'Ajuster le coffre', html: '<p class="aide">D\'après le registre, le coffre contient <b>' + esc(fmtS(S.d.solde)) + '</b>. Indiquez ce qu\'il contient vraiment : l\'écart est noté dans le registre.</p>' +
      champ('co-r', 'Montant réellement dans le coffre', S.d.solde, 'type="number" min="0" step="1" inputmode="numeric"') + champ('co-m', 'Motif (facultatif)', '', 'maxlength="120"'),
      boutons: [{ t: 'Annuler' }, { t: 'Ajuster', cls: 'plein', f: async () => { maj(await api('ajusterCoffre', { reel: val('co-r'), motif: val('co-m') })); toast('Coffre ajusté.'); } }] });
  }
  function ouvrirPermis() {
    fenetre({ titre: 'Délivrer un permis de chasse', html: '<p class="aide">Le permis est valable à vie. Son prix entre dans le coffre.</p>' +
      '<div class="rang">' + champ('pe-n', 'Nom du chasseur', '', 'maxlength="60" autocomplete="off"') + champ('pe-r', 'Race (facultatif)', '', 'maxlength="40" list="pe-races"') + '</div>' +
      '<datalist id="pe-races">' + ['Nordique', 'Impérial', 'Brétonne', 'Rougegarde', 'Altmer', 'Bosmer', 'Dunmer', 'Orque', 'Khajiit', 'Argonien'].map(x => '<option value="' + x + '">').join('') + '</datalist>' +
      champ('pe-p', 'Prix payé (septimes)', S.d.params.prix_permis, 'type="number" min="0" step="1" inputmode="numeric"') + zone('pe-no', 'Note (facultatif)', ''),
      boutons: [{ t: 'Annuler' }, { t: 'Délivrer le permis', cls: 'plein', f: async () => {
        const d = await api('delivrerPermis', { nom: val('pe-n'), race: val('pe-r'), prix: val('pe-p'), note: val('pe-no') });
        maj(d); toast('Permis délivré.'); setTimeout(() => voirPermis(d.nouveau), 0); } }] });
  }
  function textePermis(c) { return 'PERMIS DE CHASSE ' + c.permis + '\nTitulaire : ' + c.nom + (c.race ? ' (' + c.race + ')' : '') + '\nDélivré le ' + fmtD(c.delivre_le) + ' par ' + c.delivre_par + ' — ' + S.d.params.nom + '\nValable à vie' + (c.statut === 'retire' ? '\nRETIRÉ : ' + c.motif : ''); }
  function voirPermis(id) {
    const c = S.d.chasseurs.find(x => x.id === id); if (!c) return;
    fenetre({ titre: 'Permis de chasse', html: '<div class="permis"><span class="no">' + esc(c.permis) + '</span><h3>' + esc(S.d.params.nom) + '</h3><p class="meta" style="margin:2px 0 0">Permis de chasse — valable à vie</p>' +
      '<dl><dt>Titulaire</dt><dd>' + esc(c.nom) + '</dd>' + (c.race ? '<dt>Race</dt><dd>' + esc(c.race) + '</dd>' : '') + '<dt>Délivré le</dt><dd>' + esc(fmtD(c.delivre_le)) + '</dd><dt>Par</dt><dd>' + esc(c.delivre_par) + '</dd><dt>Statut</dt><dd>' + (c.statut === 'retire' ? '<span class="pastille retire">Retiré</span> ' + esc(c.motif) : '<span class="pastille ok">Valide</span>') + '</dd></dl></div>',
      boutons: [{ t: '🖨 Imprimer / PDF', cls: 'plein gauche', f: async () => { imprimerPermis(c.id); return false; } }, { t: 'Copier le texte', f: async () => { try { await navigator.clipboard.writeText(textePermis(c)); toast('Texte du permis copié.'); } catch (e) { throw new Error('Copie impossible dans ce navigateur.'); } return false; } }, { t: 'Fermer' }] });
  }
  /** Le permis en parchemin elfique, dans une fenêtre à imprimer (« Enregistrer en PDF » dans la boîte d'impression). */
  function imprimerPermis(id) {
    const c = S.d.chasseurs.find(x => x.id === id); if (!c) return;
    const w = window.open('', '_blank');
    if (!w) return toast('Autorisez les fenêtres surgissantes pour imprimer le permis.', true);
    const d = new Date(c.delivre_le + 'T12:00:00'), date = isNaN(d) ? fmtD(c.delivre_le) : d.getDate() + (d.getDate() === 1 ? 'er' : '') + ' ' + MOIS[d.getMonth()] + ' ' + d.getFullYear();
    const feuille = '<svg viewBox="0 0 40 40"><path d="M20 3 C30 11 30 27 20 37 C10 27 10 11 20 3 Z" fill="#7fa36f"/><path d="M20 5 V35 M20 13 L15 10 M20 19 L13 15 M20 25 L14 22 M20 13 L25 10 M20 19 L27 15 M20 25 L26 22" stroke="#3f5f3a" stroke-width="1" fill="none" stroke-linecap="round"/></svg>';
    w.document.write('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Permis de chasse ' + esc(c.permis) + ' — ' + esc(c.nom) + '</title>' +
      '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Cinzel+Decorative:wght@700&family=Cinzel:wght@500;700&family=Cormorant+Garamond:ital,wght@1,500;1,600&family=Pinyon+Script&display=swap" rel="stylesheet">' +
      '<style>@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0}body{width:210mm;height:297mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;color:#3a2a14;font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;' +
      'background:radial-gradient(ellipse at 50% 40%,#fbf3dc 0,#f1e2bb 55%,#d9bf86 100%);position:relative}' +
      'body::before{content:"";position:absolute;inset:0;opacity:.35;background:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'300\' height=\'300\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence baseFrequency=\'.8\' numOctaves=\'3\'/%3E%3CfeColorMatrix values=\'0 0 0 0 .45 0 0 0 0 .33 0 0 0 0 .15 0 0 0 .5 0\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/%3E%3C/svg%3E")}' +
      '.cadre{position:absolute;inset:12mm;border:1.5pt solid #a47f32;border-radius:6mm}.cadre::after{content:"";position:absolute;inset:2.5mm;border:.6pt solid rgba(164,127,50,.6);border-radius:4.5mm}' +
      '.coin{position:absolute;width:20mm;height:20mm}.coin svg{width:100%;height:100%}.c1{top:8mm;left:8mm;transform:rotate(-45deg)}.c2{top:8mm;right:8mm;transform:rotate(45deg)}.c3{bottom:8mm;left:8mm;transform:rotate(-135deg)}.c4{bottom:8mm;right:8mm;transform:rotate(135deg)}' +
      '.page{position:relative;height:297mm;padding:30mm 28mm 22mm;text-align:center;display:flex;flex-direction:column}' +
      '.embleme{width:30mm;height:30mm;margin:0 auto 4mm}h1{font-family:"Cinzel Decorative",serif;font-style:normal;font-size:26pt;margin:0;color:#2f4a2c;letter-spacing:.02em}' +
      '.sous{font-family:Cinzel,serif;font-style:normal;font-size:11pt;letter-spacing:.2em;color:#7a5a22;margin:2mm 0 0}.orn{color:#a47f32;font-style:normal;font-size:16pt;margin:5mm 0}' +
      '.no{font-family:Cinzel,serif;font-style:normal;font-weight:700;color:#8a4b22;font-size:13pt;letter-spacing:.12em}' +
      'p{font-size:15.5pt;line-height:1.6;margin:0 0 4mm}.nom{font-family:"Cinzel Decorative",serif;font-style:normal;font-size:24pt;color:#2f4a2c;margin:4mm 0 2mm;display:block}' +
      '.vie{display:inline-block;margin-top:3mm;padding:1.5mm 7mm;border:1pt solid #a47f32;border-radius:20mm;font-family:Cinzel,serif;font-style:normal;font-size:10.5pt;letter-spacing:.15em;color:#5a4318}' +
      '.retire{color:#8b2a1e;border-color:#8b2a1e}' +
      '.bas{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end}' +
      '.sceau{width:40mm;height:40mm;border:1pt dashed rgba(122,90,34,.7);border-radius:50%;display:grid;place-items:center;font-size:10.5pt;color:rgba(90,67,24,.8);line-height:1.3}' +
      '.sig{width:80mm}.sig .main{font-family:"Pinyon Script",cursive;font-style:normal;font-size:38pt;color:#2b2140;display:block;transform:rotate(-4deg);margin-bottom:-1mm}' +
      '.sig .trait{border-top:.8pt solid rgba(58,42,20,.7);padding-top:2mm;font-size:12pt;line-height:1.35}.sig .trait b{font-family:Cinzel,serif;font-style:normal;font-weight:500;letter-spacing:.06em;display:block}' +
      '.imprimer{position:fixed;top:10px;right:10px;font:600 14px system-ui;padding:10px 16px;border-radius:999px;border:1px solid #a47f32;background:#2f4a2c;color:#f3e3b0;cursor:pointer}@media print{.imprimer{display:none}}</style></head><body>' +
      '<div class="cadre"></div>' + [1, 2, 3, 4].map(i => '<div class="coin c' + i + '">' + feuille + '</div>').join('') +
      '<div class="page"><svg class="embleme" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" fill="#21402f" stroke="#a47f32" stroke-width="1.6"/><circle cx="32" cy="32" r="25" fill="none" stroke="#c9a24b" stroke-width=".6" stroke-dasharray="1 3"/><path d="M32 12 C44 22 44 38 32 52 C20 38 20 22 32 12 Z" fill="#8fbf95"/><path d="M32 14 V50 M32 24 L26 20 M32 31 L24 26 M32 38 L25 34 M32 24 L38 20 M32 31 L40 26 M32 38 L39 34" stroke="#21402f" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M46 14 A10 10 0 1 0 50 26 A8 8 0 1 1 46 14 Z" fill="#ecdcaa"/></svg>' +
      '<h1>Permis de chasse</h1><p class="sous">' + esc(S.d.params.nom.toUpperCase()) + '</p><div class="orn">❦ ⁂ ❦</div><div class="no">N° ' + esc(c.permis) + '</div>' +
      '<p style="margin-top:8mm">Par la présente, le garde forestier atteste que</p><span class="nom">' + esc(c.nom) + '</span>' + (c.race ? '<p>de race ' + esc(c.race.toLowerCase()) + ',</p>' : '') +
      '<p>est autorisé à chasser le gibier des forêts, des plaines et des monts, dans le respect des lois de la chasse et des consignes des gardes.</p>' +
      '<p>Ce permis lui est délivré le ' + esc(date) + ', moyennant la somme de ' + esc(fmtS(c.prix)) + '. Il doit pouvoir être présenté à tout garde qui en fait la demande.</p>' +
      '<div><span class="vie' + (c.statut === 'retire' ? ' retire' : '') + '">' + (c.statut === 'retire' ? 'Permis retiré — ' + esc(c.motif) : 'Valable à vie') + '</span></div>' +
      '<div class="bas"><div class="sceau">Sceau de la<br>garde forestière<br><small>(à apposer)</small></div><div class="sig"><span class="main">Enorial</span><div class="trait"><b>Enorial</b>Garde forestier</div></div></div></div>' +
      '<button class="imprimer" onclick="window.print()">Imprimer / enregistrer en PDF</button>' +
      '<scr' + 'ipt>(document.fonts ? document.fonts.ready : Promise.resolve()).then(function(){ setTimeout(function(){ window.print(); }, 300); });</scr' + 'ipt></body></html>');
    w.document.close();
  }
  function ouvrirChasseur(id) {
    const c = S.d.chasseurs.find(x => x.id === id); if (!c) return;
    fenetre({ titre: c.nom + ' — ' + c.permis, html: '<div class="rang">' + champ('ch-n', 'Nom', c.nom, 'maxlength="60"') + champ('ch-r', 'Race', c.race, 'maxlength="40"') + '</div>' + zone('ch-no', 'Note', c.note),
      boutons: [{ t: 'Annuler' }, { t: 'Enregistrer', cls: 'plein', f: async () => { maj(await api('modifierChasseur', { id, nom: val('ch-n'), race: val('ch-r'), note: val('ch-no') })); toast('Fiche mise à jour.'); } }] });
  }
  function ouvrirStatut(id) {
    const c = S.d.chasseurs.find(x => x.id === id); if (!c) return;
    if (c.statut === 'retire') return fenetre({ titre: 'Rétablir le permis de ' + c.nom, html: '<p>Le permis ' + esc(c.permis) + ' redevient valide. Aucun nouveau paiement n\'est demandé.</p>', boutons: [{ t: 'Annuler' }, { t: 'Rétablir', cls: 'plein', f: async () => { maj(await api('statutPermis', { id, statut: 'valide' })); toast('Permis rétabli.'); } }] });
    fenetre({ titre: 'Retirer le permis de ' + c.nom, html: '<p class="aide">Le prix payé reste acquis. Le permis pourra être rétabli plus tard.</p>' + champ('st-m', 'Motif', '', 'maxlength="200" placeholder="Ex. : braconnage dans la réserve"'),
      boutons: [{ t: 'Annuler' }, { t: 'Retirer le permis', cls: 'danger', f: async () => { maj(await api('statutPermis', { id, statut: 'retire', motif: val('st-m') })); toast('Permis retiré.'); } }] });
  }
  function ouvrirRessource(id) {
    const r = id ? res(id) : null, cats = [...new Set(S.d.ressources.map(x => x.categorie).filter(Boolean))].sort();
    fenetre({ titre: r ? r.nom : 'Nouvelle ressource', html:
      '<div class="rang nom-cat">' + champ('re-n', 'Nom', r && r.nom, 'maxlength="60"') + champ('re-c', 'Catégorie', r ? r.categorie : '', 'maxlength="40" list="re-cats" placeholder="Peaux, Viandes…"') + '</div><datalist id="re-cats">' + cats.map(c => '<option value="' + esc(c) + '">').join('') + '</datalist>' +
      '<fieldset class="cadre-prix"><legend>Prix à l\'unité</legend><div class="rang trois">' + champ('re-pa', 'Achat', r ? r.prix_achat : 0, 'type="number" min="0" step="1" inputmode="numeric"', 'septimes') +
        champ('re-pv', 'Vente à la Brèche', r ? r.prix_vente : 0, 'type="number" min="0" step="1" inputmode="numeric"', 'septimes') + champ('re-ph', 'Vente hors Brèche', r ? r.prix_vente_hb : 0, 'type="number" min="0" step="1" inputmode="numeric"', 'septimes') + '</div>' +
        '<p class="marges">Marge par pièce : <b id="re-marge"></b> à la Brèche · <b id="re-marge2"></b> hors Brèche</p></fieldset>' +
      '<div class="rang">' + (r ? '<div class="champ stock-actuel"><span class="lib">Stock actuel</span><b>' + fmtN(r.stock) + '</b><small>Acheter, Vendre ou Inventaire pour le changer</small></div>' : champ('re-s', 'Stock de départ', 0, 'type="number" min="0" step="1" inputmode="numeric"')) + champ('re-se', 'Seuil d\'alerte', r ? r.seuil : 0, 'type="number" min="0" step="1" inputmode="numeric"', 'pièces') + '</div>' +
      champ('re-al', 'Autres noms (facultatif)', r ? (r.alias || []).join(', ') : '', 'maxlength="600" placeholder="Ex. : Deer Hide, Peau de cerf (Fine) — séparés par des virgules"') +
      zone('re-no', 'Note (facultatif)', r && r.note) + '<p class="aide">Les autres noms servent à reconnaître la ressource sur les captures d\'écran (objets restés en anglais, noms abrégés…).</p>',
      ouvert: () => { const m = () => [['re-pv', 're-marge'], ['re-ph', 're-marge2']].forEach(([v, o]) => { const d = num($(v).value) - num($('re-pa').value); $(o).textContent = (d > 0 ? '+ ' : '') + fmtS(d); $(o).className = d > 0 ? 'plus' : d < 0 ? 'moins' : ''; }); ['re-pa', 're-pv', 're-ph'].forEach(k => $(k).addEventListener('input', m)); m(); },
      boutons: (r && S.d.moi.admin ? [{ t: 'Supprimer', cls: 'danger gauche', confirmer: 'Confirmer la suppression', f: async () => { maj(await api('supprimerRessource', { id })); toast('Ressource retirée.'); } }] : [])
        .concat([{ t: 'Annuler' }, { t: 'Enregistrer', cls: 'plein', f: async () => { maj(await api('enregistrerRessource', { id: r ? r.id : '', nom: val('re-n'), categorie: val('re-c'), prix_achat: val('re-pa'), prix_vente: val('re-pv'), prix_vente_hb: val('re-ph'), alias: val('re-al'), stock: val('re-s'), seuil: val('re-se'), note: val('re-no') })); toast(r ? 'Ressource mise à jour.' : 'Ressource ajoutée.'); } }]) });
  }
  /** Achat ou vente de plusieurs ressources : le prix de la fiche est proposé, on peut le négocier. */
  function ouvrirEchange(sens, chasseur, client) {
    const rs = S.d.ressources.filter(r => r.actif === '1').sort((a, b) => (a.categorie || '').localeCompare(b.categorie || '', 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    if (!rs.length) return toast('Ajoutez d\'abord des ressources.', true);
    const opts = '<option value="">— Ressource —</option>' + [...new Set(rs.map(r => r.categorie || 'Divers'))].map(c => '<optgroup label="' + esc(c) + '">' + rs.filter(r => (r.categorie || 'Divers') === c).map(r => '<option value="' + esc(r.id) + '">' + esc(r.nom) + ' (' + fmtN(r.stock) + ')</option>').join('') + '</optgroup>').join('');
    const ligne = () => '<tr><td><select class="e-r">' + opts + '</select></td><td style="width:110px"><input class="e-q" type="number" min="1" step="1" placeholder="Qté"></td><td style="width:130px"><input class="e-p" type="number" min="0" step="1" placeholder="Prix"></td><td class="num e-t" style="width:130px"></td><td style="width:44px"><button type="button" class="btn petit e-x" aria-label="Retirer la ligne">✕</button></td></tr>';
    let lieu = sens === 'vente' ? (lire('gc-lieu') || 'breche') : '';
    const prixDe = r => sens === 'achat' ? r.prix_achat : prixClient(clientDe($('e-cl') && $('e-cl').value), r, lieu);
    fenetre({ titre: sens === 'achat' ? 'Acheter des ressources' : 'Vendre des ressources', large: true, html:
      (sens === 'vente' ? '<div class="champ"><span class="lib">Où a lieu la vente ?</span><div class="lieux" role="radiogroup">' + [['breche', 'À la Brèche'], ['hors', 'Hors Brèche']].map(x => '<button type="button" role="radio" data-lieu="' + x[0] + '" aria-checked="' + (x[0] === lieu) + '" class="' + (x[0] === lieu ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div></div>' : '') +
      (sens === 'achat' ? '<div class="rang">' + liste('e-ch', 'Gibier rapporté par un chasseur ?', [['', '— Non, autre fournisseur —']].concat(S.d.chasseurs.filter(c => c.statut !== 'retire').sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(c => [c.id, c.nom + ' (' + c.permis + ')'])), chasseur || '') + champ('e-tiers', 'Acheté à (facultatif)', '', 'maxlength="80"') + '</div>'
        : '<div class="rang">' + liste('e-cl', 'Client régulier ?', [['', '— Non, client de passage —']].concat(clientsActifs().map(c => [c.id, c.nom + (c.genre ? ' (' + c.genre + ')' : '')])), client || '') + champ('e-tiers', 'Vendu à (facultatif)', '', 'maxlength="80"') + '</div><p class="aide" id="e-cl-aide"></p>') +
      '<div class="defile" style="margin-top:12px"><table class="lignes-ech"><thead><tr><th>Ressource</th><th>Quantité</th><th>Prix l\'unité</th><th class="num">Total</th><th></th></tr></thead><tbody id="e-lignes">' + ligne() + '</tbody></table></div>' +
      '<button type="button" class="btn petit" id="e-plus" style="margin-top:8px">+ Une ligne</button>' +
      '<p class="total" id="e-total"></p>',
      ouvert: () => {
        const calc = () => { let t = 0;
          $('e-lignes').querySelectorAll('tr').forEach(tr => { const q = num(tr.querySelector('.e-q').value), p = num(tr.querySelector('.e-p').value); tr.querySelector('.e-t').textContent = q ? fmtS(q * p) : ''; t += q * p; });
          $('e-total').innerHTML = esc(fmtS(t)) + '<small>' + (sens === 'achat' ? 'sortira du coffre (reste ' + esc(fmtS(S.d.solde - t)) + ')' : 'entrera dans le coffre') + '</small>'; };
        // le prix proposé suit le lieu de vente, tant qu'on ne l'a pas changé à la main
        document.querySelectorAll('.lieux button').forEach(b => b.onclick = () => { lieu = b.dataset.lieu; ecrire('gc-lieu', lieu);
          document.querySelectorAll('.lieux button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
          $('e-lignes').querySelectorAll('tr').forEach(tr => { const r = res(tr.querySelector('.e-r').value), p = tr.querySelector('.e-p'); if (r && p.dataset.auto === '1') p.value = prixDe(r); }); calc(); });
        $('e-lignes').addEventListener('input', e => { if (e.target.classList.contains('e-p')) e.target.dataset.auto = ''; });
        $('e-lignes').addEventListener('change', e => { if (e.target.classList.contains('e-r')) { const r = res(e.target.value), tr = e.target.closest('tr'); if (r) { const p = tr.querySelector('.e-p'); p.value = prixDe(r); p.dataset.auto = '1'; if (sens === 'vente') tr.querySelector('.e-q').max = r.stock; tr.querySelector('.e-q').focus(); } } calc(); });
        $('e-lignes').addEventListener('input', calc);
        $('e-lignes').addEventListener('click', e => { if (e.target.closest('.e-x')) { const tb = $('e-lignes'); if (tb.rows.length > 1) e.target.closest('tr').remove(); else tb.querySelectorAll('input, select').forEach(x => { x.value = ''; }); calc(); } });
        if ($('e-cl')) { const majC = () => { const c = clientDe($('e-cl').value); $('e-tiers').closest('.champ').hidden = !!c;
            $('e-cl-aide').textContent = c ? (Object.keys(c.prix).length ? Object.keys(c.prix).length + ' prix spécia' + (Object.keys(c.prix).length > 1 ? 'ux' : 'l') : 'Pas de prix spécial') + (c.remise ? ' · remise de ' + c.remise + ' % sur le reste' : '') + '. Les prix proposés en tiennent compte.' : '';
            $('e-lignes').querySelectorAll('tr').forEach(tr => { const r = res(tr.querySelector('.e-r').value), p = tr.querySelector('.e-p'); if (r && p.dataset.auto === '1') p.value = prixDe(r); }); calc(); };
          $('e-cl').addEventListener('change', majC); majC(); }
        if ($('e-ch')) { const majT = () => { $('e-tiers').closest('.champ').hidden = !!$('e-ch').value; }; $('e-ch').addEventListener('change', majT); majT(); }
        $('e-plus').onclick = () => { $('e-lignes').insertAdjacentHTML('beforeend', ligne()); $('e-lignes').lastElementChild.querySelector('select').focus(); };
        calc();
      },
      boutons: [{ t: 'Annuler' }, { t: sens === 'achat' ? 'Acheter' : 'Vendre', cls: sens === 'achat' ? 'cuir' : 'vert', f: async () => {
        const lignes = [...$('e-lignes').querySelectorAll('tr')].map(tr => ({ id: tr.querySelector('.e-r').value, quantite: tr.querySelector('.e-q').value, prix: tr.querySelector('.e-p').value })).filter(l => l.id && num(l.quantite) > 0);
        maj(await api('echange', { sens, lieu, chasseur: sens === 'achat' ? val('e-ch') : '', client: sens === 'vente' ? val('e-cl') : '', tiers: val('e-tiers'), lignes }));
        toast(sens === 'achat' ? 'Achat enregistré : stock et coffre à jour.' : 'Vente ' + (lieu === 'hors' ? 'hors Brèche' : 'à la Brèche') + ' enregistrée : stock et coffre à jour.'); } }] });
  }
  function ouvrirInventaire() {
    const rs = S.d.ressources.filter(r => r.actif === '1').sort((a, b) => (a.categorie || '').localeCompare(b.categorie || '', 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    fenetre({ titre: 'Inventaire', large: true, html: '<p class="aide">Indiquez ce que vous avez réellement compté. Seules les lignes changées sont enregistrées (sans mouvement d\'argent).</p>' +
      '<div class="defile"><table><thead><tr><th>Ressource</th><th class="num">Au registre</th><th style="width:140px">Compté</th></tr></thead><tbody>' +
      rs.map(r => '<tr><td>' + esc(r.nom) + ' <span class="meta">' + esc(r.categorie) + '</span></td><td class="num">' + fmtN(r.stock) + '</td><td><input class="inv" data-id="' + esc(r.id) + '" type="number" min="0" step="1" value="' + r.stock + '"></td></tr>').join('') + '</tbody></table></div>' + champ('inv-m', 'Motif (facultatif)', '', 'maxlength="120" placeholder="Ex. : comptage de fin de semaine"'),
      boutons: [{ t: 'Annuler' }, { t: 'Enregistrer l\'inventaire', cls: 'plein', f: async () => {
        const lignes = [...document.querySelectorAll('.inv')].filter(i => num(i.value) !== (res(i.dataset.id) || {}).stock).map(i => ({ id: i.dataset.id, stock: i.value }));
        if (!lignes.length) throw new Error('Aucune quantité n\'a changé.');
        maj(await api('inventaire', { lignes, motif: val('inv-m') })); toast('Inventaire enregistré (' + lignes.length + ' ressource(s)).'); } }] });
  }
  function ouvrirCompte(nom) {
    const c = nom ? S.d.comptes.find(x => x.nom === nom) : null, moi = c && c.nom === S.d.moi.nom;
    fenetre({ titre: c ? c.nom : 'Nouveau compte', html: '<div class="rang">' + champ('cp-n', 'Nom', c && c.nom, 'maxlength="40"') + champ('cp-r', 'Rôle', c ? c.role : 'Garde', 'maxlength="40"') + '</div>' +
      champ('cp-m', c ? 'Nouveau mot de passe (laisser vide = inchangé)' : 'Mot de passe (4 caractères au moins)', '', 'type="text" autocomplete="off" maxlength="60"') +
      (moi ? '' : caseC('cp-a', 'Administrateur (comptes, réglages, annulations, retraits de permis)', c && c.admin === '1') + caseC('cp-ac', 'Compte actif', !c || c.actif === '1')),
      boutons: [{ t: 'Annuler' }, { t: 'Enregistrer', cls: 'plein', f: async () => {
        maj(await api('enregistrerCompte', { ancien: c ? c.nom : '', nom: val('cp-n'), role: val('cp-r'), mdp: val('cp-m'), admin: moi ? true : val('cp-a'), actif: moi ? true : val('cp-ac') })); toast('Compte enregistré.'); } }] });
  }
  function ouvrirReglages() {
    const p = S.d.params;
    fenetre({ titre: 'Réglages', html: '<div class="rang">' + champ('rg-n', 'Nom de l\'appli', p.nom, 'maxlength="60"') + champ('rg-s', 'Sous-titre', p.sous_titre, 'maxlength="80"') + '</div>' +
      '<div class="rang">' + champ('rg-p', 'Prix du permis par défaut', p.prix_permis, 'type="number" min="0" step="1"') + champ('rg-c', 'Coffre au départ', p.coffre_depart, 'type="number" min="0" step="1"') + '</div>' +
      '<p class="aide">Le coffre au départ est ce qu\'il y avait avant le premier mouvement du registre.</p>',
      boutons: [{ t: 'Annuler' }, { t: 'Enregistrer', cls: 'plein', f: async () => { maj(await api('parametres', { nom: val('rg-n'), sous_titre: val('rg-s'), prix_permis: val('rg-p'), coffre_depart: val('rg-c') })); toast('Réglages enregistrés.'); } }] });
  }
  function ouvrirMdp() {
    fenetre({ titre: 'Mon mot de passe', html: champ('md-a', 'Mot de passe actuel', '', 'type="password" autocomplete="current-password"') + champ('md-n', 'Nouveau mot de passe', '', 'type="password" autocomplete="new-password"') + champ('md-c', 'Confirmer', '', 'type="password" autocomplete="new-password"'),
      boutons: [{ t: 'Annuler' }, { t: 'Changer', cls: 'plein', f: async () => {
        if (val('md-n') !== val('md-c')) throw new Error('Les deux mots de passe ne correspondent pas.');
        await api('monMotDePasse', { ancien: $('md-a').value, nouveau: $('md-n').value }); toast('Mot de passe changé : reconnectez-vous.'); setTimeout(() => deconnecter(true), 600); } }] });
  }
  // ---------- fenêtres du commerce ----------
  const optsRessources = (v, vide) => { const rs = S.d.ressources.filter(r => r.actif === '1' || r.id === v).sort((a, b) => (a.categorie || '').localeCompare(b.categorie || '', 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    return '<option value="">' + (vide || '— Ressource —') + '</option>' + [...new Set(rs.map(r => r.categorie || 'Divers'))].map(c => '<optgroup label="' + esc(c) + '">' + rs.filter(r => (r.categorie || 'Divers') === c).map(r => '<option value="' + esc(r.id) + '"' + (r.id === v ? ' selected' : '') + '>' + esc(r.nom) + '</option>').join('') + '</optgroup>').join(''); };
  function ouvrirClient(id) {
    const c = clientDe(id), genres = [...new Set(['Châtellerie', 'Taverne', 'Boucherie', 'Marchand', 'Forgeron', 'Tannerie'].concat((S.d.clients || []).map(x => x.genre).filter(Boolean)))];
    const lp = (rid, p) => '<tr><td><select class="cp-r">' + optsRessources(rid) + '</select></td><td style="width:150px"><input class="cp-p" type="number" min="0" step="1" value="' + esc(p == null ? '' : p) + '" placeholder="Prix"></td><td class="meta cp-n" style="width:170px"></td><td style="width:44px"><button type="button" class="btn petit cp-x" aria-label="Retirer">✕</button></td></tr>';
    const prix = c ? Object.keys(c.prix) : [];
    fenetre({ titre: c ? c.nom : 'Nouveau client', large: true, html:
      '<div class="rang">' + champ('cl-n', 'Nom', c && c.nom, 'maxlength="60" placeholder="Ex. : Taverne du Pendu"') + champ('cl-g', 'Type', c && c.genre, 'maxlength="40" list="cl-gl" placeholder="Taverne, boucherie…"') + '</div><datalist id="cl-gl">' + genres.map(g => '<option value="' + esc(g) + '">').join('') + '</datalist>' +
      '<div class="rang">' + champ('cl-c', 'Contact (facultatif)', c && c.contact, 'maxlength="80" placeholder="Ex. : Hulda, la tenancière"') + champ('cl-r', 'Remise sur les autres ressources', c ? c.remise || '' : '', 'type="number" min="0" max="100" step="1" placeholder="0"', '%') + '</div>' +
      '<div class="champ"><span class="lib">Prix spéciaux</span><p class="aide">Un prix fixe par ressource pour ce client, à la Brèche comme ailleurs. Les autres ressources suivent le prix normal (moins la remise).</p>' +
      '<div class="defile"><table class="lignes-ech"><tbody id="cl-prix">' + (prix.length ? prix.map(r => lp(r, c.prix[r])).join('') : lp('', '')) + '</tbody></table></div><button type="button" class="btn petit" id="cl-plus" style="margin-top:8px">+ Un prix spécial</button></div>' +
      zone('cl-no', 'Note (facultatif)', c && c.note) + (c ? caseC('cl-a', 'Client actif', c.actif === '1') : ''),
      ouvert: () => {
        const info = tr => { const r = res(tr.querySelector('.cp-r').value); tr.querySelector('.cp-n').textContent = r ? 'normal : ' + fmtN(r.prix_vente) + ' / ' + fmtN(r.prix_vente_hb) + ' hors' : ''; };
        $('cl-prix').querySelectorAll('tr').forEach(info);
        $('cl-prix').addEventListener('change', e => { if (e.target.classList.contains('cp-r')) info(e.target.closest('tr')); });
        $('cl-prix').addEventListener('click', e => { if (e.target.closest('.cp-x')) { if ($('cl-prix').rows.length > 1) e.target.closest('tr').remove(); else $('cl-prix').querySelectorAll('input, select').forEach(x => { x.value = ''; }); } });
        $('cl-plus').onclick = () => { $('cl-prix').insertAdjacentHTML('beforeend', lp('', '')); $('cl-prix').lastElementChild.querySelector('select').focus(); };
      },
      boutons: [{ t: 'Annuler' }, { t: 'Enregistrer', cls: 'plein', f: async () => {
        const prix = [...$('cl-prix').querySelectorAll('tr')].map(tr => ({ id: tr.querySelector('.cp-r').value, prix: tr.querySelector('.cp-p').value.trim() })).filter(p => p.id && p.prix !== '');
        maj(await api('enregistrerClient', { id: c ? c.id : '', nom: val('cl-n'), genre: val('cl-g'), contact: val('cl-c'), remise: val('cl-r') || 0, prix, note: val('cl-no'), actif: c ? val('cl-a') : true }));
        toast(c ? 'Client enregistré.' : 'Client ajouté.'); } }] });
  }
  function ficheClient(id) {
    const c = clientDe(id); if (!c) return;
    const a = achatsDe(c), ks = (S.d.contrats || []).filter(k => k.client === c.id), prix = Object.keys(c.prix).map(r => [res(r), c.prix[r]]).filter(x => x[0]);
    const parRes = {}; a.forEach(m => { if (m.ressource) { const x = parRes[m.ressource] || (parRes[m.ressource] = { q: 0, v: 0 }); x.q += num(m.quantite); x.v += m.montant; } });
    const top = Object.keys(parRes).map(id => [res(id), parRes[id]]).filter(x => x[0]).sort((p, q) => q[1].v - p[1].v).slice(0, 6);
    fenetre({ titre: c.nom, large: true, html:
      '<p class="meta">' + esc([c.genre, c.contact].filter(Boolean).join(' — ')) + '</p>' + (c.note ? '<p>' + esc(c.note) + '</p>' : '') +
      '<div class="chiffres petits"><div class="chiffre"><b>' + esc(fmtS(a.reduce((t, m) => t + m.montant, 0))) + '</b><small>achetés en tout</small></div><div class="chiffre"><b>' + ks.filter(k => k.statut === 'en_cours').length + '</b><small>contrat(s) en cours</small></div><div class="chiffre"><b>' + ks.length + '</b><small>contrat(s) en tout</small></div></div>' +
      '<div class="deux"><div><h3>Ses prix</h3>' + (prix.length ? '<table><tbody>' + prix.map(x => '<tr><td>' + esc(x[0].nom) + '</td><td class="num"><b>' + esc(fmtS(x[1])) + '</b></td><td class="num meta">' + (x[0].prix_vente ? 'au lieu de ' + fmtN(x[0].prix_vente) : '') + '</td></tr>').join('') + '</tbody></table>' : '<p class="meta">Aucun prix spécial.</p>') + (c.remise ? '<p class="meta">Remise de ' + c.remise + ' % sur le reste.</p>' : '') + '</div>' +
      '<div><h3>Ce qu\'il achète le plus</h3>' + (top.length ? '<table><tbody>' + top.map(x => '<tr><td>' + esc(x[0].nom) + '</td><td class="num">' + fmtN(x[1].q) + ' pièces</td><td class="num"><b>' + esc(fmtS(x[1].v)) + '</b></td></tr>').join('') + '</tbody></table>' : '<p class="meta">Rien pour l\'instant.</p>') + '</div></div>' +
      '<h3>Derniers achats</h3>' + (a.length ? '<div class="defile"><table><tbody>' + a.slice(0, 15).map(m => '<tr><td class="meta">' + esc(fmtD(m.date)) + '</td><td>' + esc(m.libelle) + '</td><td class="num"><b>' + esc(fmtS(m.montant)) + '</b></td></tr>').join('') + '</tbody></table></div>' : '<p class="meta">Aucun achat enregistré.</p>'),
      boutons: [{ t: 'Fermer' }, { t: 'Modifier', f: async () => { setTimeout(() => ouvrirClient(c.id), 0); } }].concat(c.actif === '1' ? [{ t: '+ Contrat', f: async () => { setTimeout(() => ouvrirContrat(null, c.id), 0); } }, { t: 'Vendre', cls: 'vert', f: async () => { setTimeout(() => ouvrirEchange('vente', null, c.id), 0); } }] : []) });
  }
  function ouvrirContrat(id, client) {
    const k = id ? S.d.contrats.find(x => x.id === id) : null, cls = clientsActifs();
    if (!cls.length) return toast('Ajoutez d\'abord un client avec « + Client ».', true);
    let lieu = k ? k.lieu : 'breche';
    const lc = (l) => '<tr data-livre="' + (l ? l.livre || 0 : 0) + '"><td><select class="k-r">' + optsRessources(l && l.ressource) + '</select></td><td style="width:110px"><input class="k-q" type="number" min="' + Math.max(1, l ? l.livre || 0 : 1) + '" step="1" placeholder="Qté" value="' + (l ? l.quantite : '') + '"></td><td style="width:130px"><input class="k-p" type="number" min="0" step="1" placeholder="Prix" value="' + (l ? l.prix : '') + '"' + (l ? '' : ' data-auto="1"') + '></td><td class="num k-t" style="width:120px"></td><td style="width:44px">' + (l && l.livre ? '<span class="meta" title="Déjà livré">' + l.livre + ' livré(s)</span>' : '<button type="button" class="btn petit k-x" aria-label="Retirer la ligne">✕</button>') + '</td></tr>';
    fenetre({ titre: k ? 'Contrat ' + k.numero : 'Nouveau contrat', large: true, html:
      '<div class="rang">' + liste('k-cl', 'Client', [['', '— Choisir —']].concat(cls.map(c => [c.id, c.nom])), k ? k.client : client || '') + champ('k-e', 'À livrer pour le (facultatif)', k ? k.echeance : '', 'type="date"') + '</div>' +
      '<div class="champ"><span class="lib">Livraison</span><div class="lieux" role="radiogroup">' + [['breche', 'À la Brèche'], ['hors', 'Hors Brèche']].map(x => '<button type="button" role="radio" data-lieu="' + x[0] + '" aria-checked="' + (x[0] === lieu) + '" class="' + (x[0] === lieu ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div></div>' +
      '<div class="defile" style="margin-top:12px"><table class="lignes-ech"><thead><tr><th>Ressource commandée</th><th>Quantité</th><th>Prix l\'unité</th><th class="num">Total</th><th></th></tr></thead><tbody id="k-lignes">' + (k ? k.lignes.map(lc).join('') : lc(null)) + '</tbody></table></div>' +
      '<button type="button" class="btn petit" id="k-plus" style="margin-top:8px">+ Une ligne</button>' + zone('k-n', 'Note (facultatif)', k && k.note) +
      '<p class="total" id="k-total"></p><p class="aide">Le prix est fixé au contrat (prix du client par défaut). L\'argent entre dans le coffre à chaque livraison.</p>',
      ouvert: () => {
        const calc = () => { let t = 0; $('k-lignes').querySelectorAll('tr').forEach(tr => { const q = num(tr.querySelector('.k-q').value), p = num(tr.querySelector('.k-p').value); tr.querySelector('.k-t').textContent = q ? fmtS(q * p) : ''; t += q * p; }); $('k-total').innerHTML = esc(fmtS(t)) + '<small>valeur du contrat</small>'; };
        const reprix = () => { const c = clientDe(val('k-cl')); $('k-lignes').querySelectorAll('tr').forEach(tr => { const r = res(tr.querySelector('.k-r').value), p = tr.querySelector('.k-p'); if (r && p.dataset.auto === '1') p.value = prixClient(c, r, lieu); }); calc(); };
        document.querySelectorAll('.lieux button').forEach(b => b.onclick = () => { lieu = b.dataset.lieu; document.querySelectorAll('.lieux button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); reprix(); });
        $('k-cl').addEventListener('change', reprix);
        $('k-lignes').addEventListener('input', e => { if (e.target.classList.contains('k-p')) e.target.dataset.auto = ''; calc(); });
        $('k-lignes').addEventListener('change', e => { if (e.target.classList.contains('k-r')) { const p = e.target.closest('tr').querySelector('.k-p'); p.dataset.auto = '1'; reprix(); e.target.closest('tr').querySelector('.k-q').focus(); } });
        $('k-lignes').addEventListener('click', e => { if (e.target.closest('.k-x')) { const tb = $('k-lignes'); if (tb.rows.length > 1) e.target.closest('tr').remove(); else tb.querySelectorAll('input, select').forEach(x => { x.value = ''; }); calc(); } });
        $('k-plus').onclick = () => { $('k-lignes').insertAdjacentHTML('beforeend', lc(null)); $('k-lignes').lastElementChild.querySelector('select').focus(); };
        calc();
      },
      boutons: [{ t: 'Annuler' }, { t: k ? 'Enregistrer' : 'Créer le contrat', cls: 'plein', f: async () => {
        const lignes = [...$('k-lignes').querySelectorAll('tr')].map(tr => ({ ressource: tr.querySelector('.k-r').value, quantite: tr.querySelector('.k-q').value, prix: tr.querySelector('.k-p').value.trim() })).filter(l => l.ressource && num(l.quantite) > 0);
        maj(await api('enregistrerContrat', { id: k ? k.id : '', client: val('k-cl'), echeance: val('k-e'), lieu, lignes, note: val('k-n') }));
        S.page = 'commerce'; history.replaceState(null, '', '#commerce'); dessiner(); toast(k ? 'Contrat enregistré.' : 'Contrat créé : l\'appli suit ce qui reste à livrer.'); } }] });
  }
  function ouvrirLivraison(id) {
    const k = S.d.contrats.find(x => x.id === id); if (!k) return;
    const c = clientDe(k.client), ls = k.lignes.filter(l => resteL(l));
    fenetre({ titre: 'Livrer le contrat ' + k.numero + ' — ' + (c ? c.nom : ''), large: true, html:
      '<p class="aide">Ce que vous livrez maintenant sort du stock et le paiement (au prix du contrat) entre dans le coffre. Une livraison peut être partielle.</p>' +
      '<div class="defile"><table class="lignes-ech"><thead><tr><th>Ressource</th><th class="num">Reste à livrer</th><th class="num">En stock</th><th style="width:130px">Livré maintenant</th><th class="num">Montant</th></tr></thead><tbody id="lv">' +
      ls.map(l => { const r = res(l.ressource) || { nom: '?', stock: 0 }, q = Math.min(resteL(l), r.stock);
        return '<tr data-r="' + esc(l.ressource) + '" data-p="' + l.prix + '"><td>' + esc(r.nom) + ' <span class="meta">' + esc(fmtS(l.prix)) + ' / pièce</span></td><td class="num"><b>' + fmtN(resteL(l)) + '</b></td><td class="num' + (r.stock < resteL(l) ? ' moins' : '') + '">' + fmtN(r.stock) + '</td><td><input class="lv-q" type="number" min="0" max="' + Math.min(resteL(l), r.stock) + '" step="1" value="' + q + '"></td><td class="num lv-t"></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="total" id="lv-total"></p>',
      ouvert: () => {
        const calc = () => { let t = 0; $('lv').querySelectorAll('tr').forEach(tr => { const v = num(tr.querySelector('.lv-q').value) * num(tr.dataset.p); tr.querySelector('.lv-t').textContent = v ? fmtS(v) : ''; t += v; }); $('lv-total').innerHTML = esc(fmtS(t)) + '<small>entrera dans le coffre</small>'; };
        $('lv').addEventListener('input', calc); calc();
      },
      boutons: [{ t: 'Annuler' }, { t: 'Livrer', cls: 'vert', f: async () => {
        const lignes = [...$('lv').querySelectorAll('tr')].map(tr => ({ id: tr.dataset.r, quantite: tr.querySelector('.lv-q').value })).filter(l => num(l.quantite) > 0);
        if (!lignes.length) throw new Error('Indiquez au moins une quantité livrée.');
        const d = await api('echange', { sens: 'vente', lieu: k.lieu || 'breche', client: k.client, contrat: k.id, lignes }); maj(d);
        const k2 = d.contrats.find(x => x.id === k.id); toast(k2 && k2.statut === 'livre' ? 'Contrat ' + k.numero + ' entièrement livré !' : 'Livraison enregistrée : stock, coffre et contrat à jour.'); } }] });
  }
  function ouvrirClore(id) {
    const k = S.d.contrats.find(x => x.id === id); if (!k) return;
    const rien = k.lignes.every(l => !l.livre);
    fenetre({ titre: (rien ? 'Annuler' : 'Clore') + ' le contrat ' + k.numero, html: '<p>' + (rien ? 'Rien n\'a encore été livré : le contrat sera annulé.' : 'Ce qui reste à livrer ne le sera pas. Les livraisons déjà faites restent dans la trésorerie.') + '</p>' + champ('kc-m', 'Motif (facultatif)', '', 'maxlength="120" placeholder="Ex. : le client a renoncé"'),
      boutons: [{ t: 'Retour' }, { t: rien ? 'Annuler le contrat' : 'Clore le contrat', cls: 'danger', f: async () => { maj(await api('statutContrat', { id, statut: 'clore', motif: val('kc-m') })); toast('Contrat ' + (rien ? 'annulé' : 'clos') + '.'); } }] });
  }
  async function annuler(id, b) {
    const m = S.d.mouvements.find(x => x.id === id); if (!m) return;
    if (b.dataset.sur !== '1') { b.dataset.sur = '1'; b.textContent = 'Confirmer'; setTimeout(() => { if (b.isConnected) { b.dataset.sur = ''; b.textContent = 'Annuler'; } }, 4000); return; }
    try { maj(await api('annulerMouvement', { id })); toast('Mouvement annulé' + (m.groupe ? ' (avec tout son échange)' : '') + '.'); } catch (e) { toast(e.message, true); }
  }

  // ---------- Inventaire depuis une capture d'écran (lecture dans le navigateur avec Tesseract) ----------
  const familleDe = r => r.categorie || 'Divers';
  const capCategories = () => [...new Set(['Peaux', 'Viandes', 'Trophées', 'Matériel'].concat((S.d.ressources || []).map(r => r.categorie).filter(Boolean)))].sort((a, b) => a.localeCompare(b, 'fr'));
  const CAP = {
    TESSERACT: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
    // Zones de l'interface (fractions de la largeur / hauteur), réglées sur une capture 16:9
    TITRE: [0.020, 0.008, 0.280, 0.058],
    LISTE: [0.038, 0.165, 0.310, 0.840],
    SEUIL_DOUTE: 65,      // confiance (0-100) sous laquelle une ligne est « à vérifier »
    SEUIL_PRODUIT: 0.75,  // ressemblance minimale pour proposer un produit automatiquement
    NOUVEAU: '__nouveau__',
    fichiers: [], lignes: null, mode: 'remplacer', famille: 'Divers', moteurs: null, occupe: false
  };
  const capSansAccents = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  function capSimilarite(a, b) {
    if (a === b) return 1;
    const n = a.length, m = b.length;
    if (!n || !m) return 0;
    let prec = Array.from({ length: m + 1 }, (_, j) => j);
    for (let i = 1; i <= n; i++) {
      const cour = [i];
      for (let j = 1; j <= m; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prec = cour;
    }
    return 1 - prec[m] / Math.max(n, m);
  }
  const CAP_RE_QTE = /[\(\[\{]\s*([0-9OoIl|]{1,6})\s*[\)\]\}]/g;
  const CAP_RE_BORDS = /^[\s\-_|.,:;~'"«»‘’]+|[\s\-_|.,:;~'"«»‘’]+$/g;
  const CAP_RE_ROMAIN = /^(?:I{1,3}|IV|VI{0,3}|IX|X)$/;
  /** « Ail (6) ♦ » → { nom: 'Ail', quantite: 6 } ; sans nombre entre parenthèses, quantité 1. */
  function capParserLigne(brut) {
    let quantite = 1, nom;
    const trouves = [...String(brut).matchAll(CAP_RE_QTE)].filter(m => /\d/.test(m[1]));
    if (trouves.length) {
      const m = trouves[trouves.length - 1];
      quantite = parseInt(m[1].replace(/[Oo]/g, '0').replace(/[Il|]/g, '1'), 10) || 1;
      nom = brut.slice(0, m.index);
    } else {
      const jetons = String(brut).split(/\s+/).filter(Boolean);
      while (jetons.length > 1 && jetons[jetons.length - 1].length <= 2 && !CAP_RE_ROMAIN.test(jetons[jetons.length - 1])) jetons.pop();
      nom = jetons.join(' ');
    }
    nom = nom.replace(/\s+/g, ' ').replace(CAP_RE_BORDS, '').replace(/^[^\p{L}\p{N}]+/u, '');
    if (nom.length < 2 || !/\p{L}{2,}/u.test(nom)) return null;
    return { nom, quantite };
  }
  /** Lignes communes en fin de capture précédente / début de la suivante : comptées une seule fois. */
  function capRetirerChevauchement(precedent, courant) {
    const memes = (a, b) => capSimilarite(capSansAccents(a.nom), capSansAccents(b.nom)) >= 0.8;
    for (let k = Math.min(precedent.length, courant.length); k >= 1; k--) {
      const tolerees = k >= 4 ? 1 : 0;
      let erreurs = 0;
      for (let i = 0; i < k && erreurs <= tolerees; i++) if (!memes(precedent[precedent.length - k + i], courant[i])) erreurs++;
      if (erreurs <= tolerees) return courant.slice(k);
    }
    return courant;
  }
  function capChargerTesseract() {
    if (window.Tesseract) return Promise.resolve();
    return new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = CAP.TESSERACT;
      s.onload = () => ok();
      s.onerror = () => ko(new Error('Le moteur de lecture n\'a pas pu être chargé. Vérifiez votre connexion puis réessayez.'));
      document.head.appendChild(s);
    });
  }
  async function capObtenirMoteurs(statut) {
    await capChargerTesseract();
    if (!CAP.moteurs) {
      const combien = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
      // français + anglais : certains objets du jeu (mods) gardent leur nom anglais
      const options = { logger: m => {
        if (m.status === 'loading tesseract core') statut('Chargement du moteur de lecture…');
        else if (m.status === 'loading language traineddata') statut('Chargement du français et de l\'anglais (la première fois seulement)…');
      } };
      CAP.moteurs = Promise.all(Array.from({ length: combien }, () => Tesseract.createWorker(['fra', 'eng'], 1, options))).catch(e => { CAP.moteurs = null; throw e; });
    }
    return CAP.moteurs;
  }
  /** Découpe une zone, l'agrandit, et la passe en texte noir sur fond blanc bien contrasté. */
  function capPreparer(bmp, zone, zoom, marge) {
    const W = bmp.width, H = bmp.height;
    const sx = Math.round(zone[0] * W), sy = Math.round(zone[1] * H), sw = Math.round((zone[2] - zone[0]) * W), sh = Math.round((zone[3] - zone[1]) * H);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * zoom)); c.height = Math.max(1, Math.round(sh * zoom));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const img = ctx.getImageData(0, 0, c.width, c.height), px = img.data, n = px.length / 4, v = new Uint8Array(n);
    let min = 255, max = 0;
    for (let i = 0; i < n; i++) { const g = 255 - Math.round(0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]); v[i] = g; if (g < min) min = g; if (g > max) max = g; }
    const k = max > min ? 255 / (max - min) : 1;
    for (let i = 0; i < n; i++) { const g = Math.round((v[i] - min) * k); px[4 * i] = px[4 * i + 1] = px[4 * i + 2] = g; px[4 * i + 3] = 255; }
    if (!marge) { ctx.putImageData(img, 0, 0); return c; }
    const c2 = document.createElement('canvas');
    c2.width = c.width + 2 * marge; c2.height = c.height + 2 * marge;
    const ctx2 = c2.getContext('2d');
    ctx2.fillStyle = '#fff'; ctx2.fillRect(0, 0, c2.width, c2.height);
    ctx2.putImageData(img, marge, marge);
    return c2;
  }
  async function capLireImage(worker, fichier) {
    const bmp = await createImageBitmap(fichier);
    const echelle = 1080 / bmp.height, avertissements = [];
    if (Math.abs(bmp.width / bmp.height - 16 / 9) > 0.05) avertissements.push('format ' + bmp.width + '×' + bmp.height + ' : prévu pour du 16:9');
    await worker.setParameters({ tessedit_pageseg_mode: '7' });
    const titre = (await worker.recognize(capPreparer(bmp, CAP.TITRE, 3 * echelle, 20))).data.text || '';
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    const liste = await worker.recognize(capPreparer(bmp, CAP.LISTE, 2 * echelle, 0));
    if (bmp.close) bmp.close();
    const objets = [];
    (liste.data.lines || []).map(l => ({ brut: (l.text || '').trim(), y: (l.bbox.y0 + l.bbox.y1) / 2, conf: l.confidence == null ? 100 : l.confidence }))
      .sort((a, b) => a.y - b.y)
      .forEach(l => {
        const p = capParserLigne(l.brut);
        if (!p) return;
        if (p.nom.length <= 3 && l.conf < 60 && p.nom !== 'Or') return;   // bruit court et incertain
        p.douteux = l.conf < CAP.SEUIL_DOUTE;
        objets.push(p);
      });
    return { titre: capSansAccents(titre.replace(/[^\p{L} ]/gu, '')), objets, avertissements };
  }
  // ---------- Correspondance avec nos produits ----------
  const capProduits = () => (S.d.ressources || []).filter(r => r.actif === '1');
  const capProduit = id => capProduits().find(e => e.id === id);
  const capAlias = () => { try { return JSON.parse(lire('gc-capture-alias') || '{}') || {}; } catch (e) { return {}; } };
  function capMemoriserAlias(lu, id) {
    if (id === CAP.NOUVEAU) return;
    const a = capAlias(); a[capSansAccents(lu)] = id || '-';
    ecrire('gc-capture-alias', JSON.stringify(a));
  }
  /** Produit le plus proche du nom lu (les mentions entre parenthèses sont ignorées) : nom du produit ou l'un de ses autres noms (ex. anglais). */
  function capTrouverProduit(lu) {
    const alias = capAlias()[capSansAccents(lu)];
    if (alias === '-') return '';
    if (alias && capProduit(alias)) return alias;
    const variantes = [capSansAccents(lu), capSansAccents(lu.replace(/\s*\([^)]*\)/g, ''))];
    let meilleur = '', score = 0;
    capProduits().forEach(p => [p.nom].concat(p.alias || []).forEach(n => { const nom = capSansAccents(n); variantes.forEach(v => { const s = capSimilarite(v, nom); if (s > score) { score = s; meilleur = p.id; } }); }));
    return score >= CAP.SEUIL_PRODUIT ? meilleur : '';
  }
  /** Nom à retenir pour un produit choisi à la main (sans la qualité entre parenthèses : « (Pristine) », « (Fine) »…), ou '' s'il est déjà connu. */
  function capNomAppris(l) {
    const p = l.manuel && l.coche && l.produit && l.produit !== CAP.NOUVEAU && capProduit(l.produit);
    if (!p) return '';
    const lu = String(l.lu).replace(/\s*\([^)]*\)/g, '').trim(), k = capSansAccents(lu);
    return lu && k !== capSansAccents(p.nom) && !(p.alias || []).some(a => capSansAccents(a) === k) ? lu : '';
  }
  // ---------- Fenêtre ----------
  function ouvrirCapture() {
    CAP.fichiers = []; CAP.lignes = null;
    fenetre({ titre: 'Inventaire depuis une capture', large: true, html:
      '<p class="aide">Captures de l\'inventaire ou du coffre de la compagnie prises avec <b>F12</b>, en 16:9. Faites défiler la liste en gardant 2 ou 3 lignes communes entre deux captures : elles ne sont comptées qu\'une fois. Les images sont lues dans votre navigateur, rien n\'est envoyé.</p>' +
      '<label class="mc-zone" id="mc-zone"><input type="file" id="mc-fichiers" multiple accept="image/*"><strong>Glissez vos captures ici</strong><span>ou cliquez pour les choisir</span></label>' +
      '<ul class="mc-liste" id="mc-liste"></ul>' +
      '<div class="mc-mode" id="mc-mode"><button type="button" data-mode="remplacer">Stock = quantité vue</button><button type="button" data-mode="ajouter">Ajouter au stock</button></div>' +
      '<p class="aide" id="mc-aide-mode"></p>' +
      '<div class="mc-actions"><button type="button" class="btn plein" id="mc-lire" disabled>Lire les captures</button></div>' +
      '<div id="mc-progression" hidden><div class="mc-barre"><i id="mc-barre"></i></div><p class="aide" id="mc-statut"></p></div>' +
      '<div id="mc-resultat" hidden>' +
        '<div class="mc-famille">' + champ('mc-fam', 'Catégorie des ressources créées', CAP.famille, 'list="mc-fams" maxlength="40"') + '<datalist id="mc-fams">' + capCategories().map(c => '<option value="' + esc(c) + '">').join('') + '</datalist></div>' +
        '<div class="defile"><table><thead><tr><th></th><th>Lu sur la capture</th><th class="num">Qté</th><th>Ressource de la compagnie</th><th class="num">Stock</th></tr></thead><tbody id="mc-table"></tbody></table></div>' +
        '<p class="aide" id="mc-resume"></p>' +
      '</div>',
      boutons: [{ t: 'Fermer' }, { t: 'Appliquer', cls: 'plein', f: capAppliquer }],
      ouvert: () => {
        $('mc-fichiers').onchange = e => { capAjouterFichiers(e.target.files); e.target.value = ''; };
        const zone = $('mc-zone');
        ['dragenter', 'dragover'].forEach(t => zone.addEventListener(t, e => { e.preventDefault(); zone.classList.add('survol'); }));
        zone.addEventListener('dragleave', () => zone.classList.remove('survol'));
        zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('survol'); if (!CAP.occupe) capAjouterFichiers(e.dataTransfer.files); });
        $('mc-liste').onclick = e => { const b = e.target.closest('[data-mc-retirer]'); if (!b || CAP.occupe) return; CAP.fichiers.splice(+b.dataset.mcRetirer, 1); CAP.lignes = null; capAfficher(); };
        $('mc-mode').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) { CAP.mode = b.dataset.mode; capAfficher(); } };
        $('mc-lire').onclick = capLire;
        $('mc-fam').oninput = () => { CAP.famille = val('mc-fam'); };
        capAfficher();
      } });
  }
  const capOuverte = () => !!$('mc-zone');
  function capAjouterFichiers(liste) {
    const images = [...liste].filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name));
    images.forEach(f => { if (!CAP.fichiers.some(x => x.name === f.name && x.size === f.size)) CAP.fichiers.push(f); });
    const tri = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
    CAP.fichiers.sort((a, b) => tri.compare(a.name, b.name));   // ordre de lecture = ordre des noms (captures Steam datées)
    if (images.length < liste.length) toast((liste.length - images.length) + ' fichier(s) ignoré(s) : seules les images sont acceptées.');
    CAP.lignes = null;
    capAfficher();
  }
  function capAfficher() {
    if (!capOuverte()) return;
    $('mc-liste').innerHTML = CAP.fichiers.map((f, i) => '<li><span>' + esc(f.name) + '</span><button type="button" data-mc-retirer="' + i + '" title="Retirer" aria-label="Retirer ' + esc(f.name) + '">×</button></li>').join('');
    $('mc-lire').disabled = CAP.occupe || !CAP.fichiers.length;
    document.querySelectorAll('#mc-mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === CAP.mode));
    $('mc-aide-mode').textContent = CAP.mode === 'remplacer'
      ? 'Le stock de chaque ressource lue devient la quantité vue sur les captures. Les ressources absentes des captures ne changent pas.'
      : 'La quantité vue s\'ajoute au stock actuel (pratique pour verser le butin d\'une chasse dans le stock).';
    capAfficherResultat();
  }
  function capAfficherResultat() {
    const zone = $('mc-resultat');
    if (!CAP.lignes) { zone.hidden = true; capMajBouton(0); return; }
    zone.hidden = false;
    const prods = capProduits().slice().sort((a, b) => familleDe(a).localeCompare(familleDe(b), 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    const options = '<option value="">— ignorer —</option><option value="' + CAP.NOUVEAU + '">➕ Créer cette ressource</option>' +
      capCategories().filter(f => prods.some(e => familleDe(e) === f)).map(f => '<optgroup label="' + esc(f) + '">' + prods.filter(e => familleDe(e) === f).map(e => '<option value="' + esc(e.id) + '">' + esc(e.nom) + '</option>').join('') + '</optgroup>').join('');
    $('mc-table').innerHTML = CAP.lignes.length ? CAP.lignes.map((l, i) =>
      '<tr class="' + (l.douteux ? 'douteux ' : '') + (l.coche && l.produit ? '' : 'ignore') + '" data-i="' + i + '">' +
      '<td><input type="checkbox" class="mc-coche" ' + (l.coche && l.produit ? 'checked' : '') + (l.produit ? '' : ' disabled') + ' aria-label="Appliquer cette ligne"></td>' +
      '<td class="mc-lu">' + (l.produit === CAP.NOUVEAU ? '<input class="mc-nom" maxlength="80" value="' + esc(l.nom || l.lu) + '" aria-label="Nom de la ressource à créer">' : esc(l.lu)) + (l.douteux ? '<span class="mc-badge" title="Lu avec peu de certitude : vérifiez">à vérifier</span>' : '') + '</td>' +
      '<td class="num"><input type="number" class="mc-qte" min="0" step="1" value="' + l.quantite + '" aria-label="Quantité lue"></td>' +
      '<td><select class="mc-produit" aria-label="Ressource de la compagnie">' + options + '</select></td>' +
      '<td class="num mc-ecart"></td></tr>').join('')
      : '<tr><td colspan="5" class="vide">Aucun objet lu : est-ce bien une capture de l\'inventaire (F12) ?</td></tr>';
    $('mc-table').querySelectorAll('tr[data-i]').forEach(tr => {
      const l = CAP.lignes[+tr.dataset.i];
      const sel = tr.querySelector('.mc-produit'), coche = tr.querySelector('.mc-coche'), qte = tr.querySelector('.mc-qte'), nom = tr.querySelector('.mc-nom');
      sel.value = l.produit || '';
      sel.onchange = () => { l.produit = sel.value; l.coche = !!sel.value; l.manuel = true; capMemoriserAlias(l.lu, sel.value); capAfficherResultat(); };
      coche.onchange = () => { l.coche = coche.checked; tr.classList.toggle('ignore', !l.coche); capMajEcarts(); };
      qte.oninput = () => { l.quantite = Math.max(0, Math.floor(num(qte.value))); capMajEcarts(); };
      if (nom) nom.oninput = () => { l.nom = nom.value; };
    });
    capMajEcarts();
  }
  /** Nouveau stock par produit (plusieurs lignes visant le même produit s'additionnent). */
  function capNouveauxStocks() {
    const vus = {};
    (CAP.lignes || []).filter(l => l.coche && l.produit && l.produit !== CAP.NOUVEAU).forEach(l => { vus[l.produit] = (vus[l.produit] || 0) + l.quantite; });
    const res = {};
    Object.keys(vus).forEach(id => { const p = capProduit(id); if (p) res[id] = { avant: p.stock, apres: CAP.mode === 'ajouter' ? p.stock + vus[id] : vus[id] }; });
    return res;
  }
  const capNouveaux = () => (CAP.lignes || []).filter(l => l.coche && l.produit === CAP.NOUVEAU && l.quantite > 0);
  function capMajBouton(n) {
    const b = [...$('f-boutons').querySelectorAll('button')].find(x => x.classList.contains('plein'));
    if (b) { b.disabled = !n; b.textContent = n ? 'Appliquer ' + n + ' changement' + (n > 1 ? 's' : '') : 'Rien à appliquer'; }
  }
  function capMajEcarts() {
    const stocks = capNouveauxStocks();
    $('mc-table').querySelectorAll('tr[data-i]').forEach(tr => {
      const l = CAP.lignes[+tr.dataset.i], td = tr.querySelector('.mc-ecart');
      const s = l.coche && l.produit ? stocks[l.produit] : null;
      td.innerHTML = l.produit === CAP.NOUVEAU ? (l.coche ? '<small>nouveau</small> → <b>' + l.quantite + '</b>' : '')
        : s ? s.avant + ' → <b>' + s.apres + '</b>' : (l.produit && capProduit(l.produit) ? '<small>' + capProduit(l.produit).stock + '</small>' : '');
    });
    const ids = Object.keys(stocks), changes = ids.filter(id => stocks[id].avant !== stocks[id].apres), crees = capNouveaux();
    const ignores = (CAP.lignes || []).filter(l => !(l.coche && l.produit)).length, douteux = (CAP.lignes || []).filter(l => l.douteux).length;
    $('mc-resume').textContent = (CAP.lignes || []).length + ' objet(s) lu(s) · ' + ids.length + ' ressource(s) reconnue(s) · ' + changes.length + ' stock(s) à corriger' +
      (crees.length ? ' · ' + crees.length + ' ressource(s) à créer' : '') + (ignores ? ' · ' + ignores + ' ignoré(s)' : '') + (douteux ? ' · ' + douteux + ' à vérifier' : '');
    capMajBouton(changes.length + crees.length);
    const appris = (CAP.lignes || []).filter(capNomAppris).length;
    if (appris && !(changes.length + crees.length)) { const b = [...$('f-boutons').querySelectorAll('button')].find(x => x.classList.contains('plein')); if (b) { b.disabled = false; b.textContent = 'Retenir ' + appris + ' nom(s)'; } }
    if (appris) $('mc-resume').textContent += ' · ' + appris + ' nom(s) appris (ex. nom anglais) : ils seront reconnus la prochaine fois';
  }
  async function capLire() {
    if (CAP.occupe || !CAP.fichiers.length) return;
    CAP.occupe = true; CAP.lignes = null;
    capAfficher();
    const statut = t => { if ($('mc-statut')) $('mc-statut').textContent = t; };
    const barre = v => { if ($('mc-barre')) $('mc-barre').style.width = Math.round(v * 100) + '%'; };
    if ($('mc-progression')) $('mc-progression').hidden = false;
    barre(0);
    try {
      statut('Démarrage du moteur de lecture…');
      const lecteurs = await capObtenirMoteurs(statut);
      const taches = CAP.fichiers.map(f => ({ f, res: null }));
      let suivante = 0, fait = 0;
      await Promise.all(lecteurs.map(async w => {
        while (suivante < taches.length) {
          const t = taches[suivante++];
          try { t.res = await capLireImage(w, t.f); } catch (e) { t.res = { titre: '', objets: [], avertissements: ['illisible'] }; }
          fait++; barre(fait / taches.length); statut('Lecture ' + fait + '/' + taches.length + '…');
        }
      }));
      // assemblage dans l'ordre : lignes communes retirées, piles d'un même objet additionnées
      const lus = [], alertes = [];
      let precTitre = null, precObjets = [];
      taches.forEach(t => {
        const { titre, objets, avertissements } = t.res;
        avertissements.forEach(a => alertes.push(t.f.name + ' : ' + a));
        const meme = precTitre !== null && capSimilarite(titre, precTitre) >= 0.7;
        (meme ? capRetirerChevauchement(precObjets, objets) : objets).forEach(o => lus.push(o));
        precTitre = titre; precObjets = objets;
      });
      const groupes = [];
      lus.forEach(o => {
        const g = groupes.find(x => capSimilarite(capSansAccents(x.lu), capSansAccents(o.nom)) >= 0.92);
        if (g) { g.quantite += o.quantite; g.douteux = g.douteux || o.douteux; } else groupes.push({ lu: o.nom, quantite: o.quantite, douteux: !!o.douteux });
      });
      groupes.forEach(g => { g.produit = capTrouverProduit(g.lu); g.coche = !!g.produit; });
      groupes.sort((a, b) => (b.produit ? 1 : 0) - (a.produit ? 1 : 0) || a.lu.localeCompare(b.lu, 'fr'));
      CAP.lignes = groupes;
      if (alertes.length) toast(alertes.join(' · '));
    } catch (e) {
      toast(e.message, true);
    } finally {
      CAP.occupe = false;
      if ($('mc-progression')) $('mc-progression').hidden = true;
      capAfficher();
    }
  }
  async function capAppliquer() {
    const stocks = capNouveauxStocks();
    const lignes = Object.keys(stocks).filter(id => stocks[id].avant !== stocks[id].apres).map(id => ({ id, quantite: stocks[id].apres }))
      .concat(capNouveaux().map(l => ({ nom: String(l.nom || l.lu).trim(), categorie: val('mc-fam') || 'Divers', quantite: l.quantite })));
    // noms lus choisis à la main (ex. nom anglais) : retenus sur le produit pour les prochaines captures
    const alias = (CAP.lignes || []).filter(capNomAppris).map(l => ({ id: l.produit, lu: capNomAppris(l) }));
    if (!lignes.length && !alias.length) return false;
    maj(await api('inventaireCapture', { lignes, alias, motif: CAP.mode === 'ajouter' ? 'capture ajoutée au stock' : 'capture d\'écran' }));
    if (!lignes.length) { toast('Noms retenus : ' + alias.length + ' ressource(s) seront reconnues aux prochaines captures.'); CAP.fichiers = []; CAP.lignes = null; return; }
    toast(lignes.length + ' changement(s) appliqué(s) au stock.');
    CAP.fichiers = []; CAP.lignes = null;
  }

  // ---------- clics ----------
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || !S.d && b.dataset.act !== 'deconnexion') return;
    const a = b.dataset.act, id = b.dataset.id, v = b.dataset.v;
    if (a === 'aller') { e.preventDefault(); S.page = v; history.replaceState(null, '', '#' + v); dessiner(); window.scrollTo(0, 0); }
    else if (a === 'filtre') { S.f[b.dataset.k] = v; dessiner(); }
    else if (a === 'op') ouvrirOperation(v);
    else if (a === 'coffre') ouvrirCoffre();
    else if (a === 'annuler') annuler(id, b);
    else if (a === 'permis') ouvrirPermis();
    else if (a === 'voirPermis') voirPermis(id);
    else if (a === 'chasseur') ouvrirChasseur(id);
    else if (a === 'statut') ouvrirStatut(id);
    else if (a === 'ressource') ouvrirRessource(id);
    else if (a === 'echange') ouvrirEchange(v);
    else if (a === 'gibier') ouvrirEchange('achat', id);
    else if (a === 'vendreA') ouvrirEchange('vente', null, id);
    else if (a === 'client') ouvrirClient(id);
    else if (a === 'ficheClient') ficheClient(id);
    else if (a === 'contrat') ouvrirContrat(id);
    else if (a === 'livrer') ouvrirLivraison(id);
    else if (a === 'clore') ouvrirClore(id);
    else if (a === 'rouvrir') api('statutContrat', { id, statut: 'rouvrir' }).then(d => { maj(d); toast('Contrat rouvert.'); }, err => toast(err.message, true));
    else if (a === 'hm') { S.f.hm = decaleMois(S.f.hm || moisCourant(), Number(v)); dessiner(); }
    else if (a === 'imprimer') imprimerPermis(id);
    else if (a === 'inventaire') ouvrirInventaire();
    else if (a === 'capture') ouvrirCapture();
    else if (a === 'compte') ouvrirCompte(id);
    else if (a === 'reglages') ouvrirReglages();
    else if (a === 'mdp') ouvrirMdp();
    else if (a === 'deconnexion') deconnecter();
  });

  demarrer();
})();
