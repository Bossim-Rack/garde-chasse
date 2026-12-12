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
  const champ = (id, lib, v, attrs) => '<label for="' + id + '">' + lib + '</label><input id="' + id + '" value="' + esc(v == null ? '' : v) + '" ' + (attrs || '') + '>';
  const zone = (id, lib, v) => '<label for="' + id + '">' + lib + '</label><textarea id="' + id + '" maxlength="300">' + esc(v || '') + '</textarea>';
  const liste = (id, lib, opts, v) => '<label for="' + id + '">' + lib + '</label><select id="' + id + '">' + opts.map(o => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>';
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
  const PAGES = [['accueil', 'Accueil'], ['tresorerie', 'Trésorerie'], ['chasseurs', 'Chasseurs'], ['ressources', 'Ressources'], ['comptes', 'Comptes', true]];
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
      '<div class="chiffre"><b>' + esc(fmtS(valeur)) + '</b><small>de ressources en stock (au prix de vente)</small></div>' +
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

  R.chasseurs = () => {
    const d = S.d, admin = d.moi.admin, q = normal(S.f.cq || ''), f = S.f.cf || 'valide';
    const l = d.chasseurs.filter(c => (f === 'tous' || (f === 'retire' ? c.statut === 'retire' : c.statut !== 'retire')) && (!q || normal(c.nom + ' ' + c.race + ' ' + c.permis + ' ' + c.note).indexOf(q) >= 0)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const valides = d.chasseurs.filter(c => c.statut !== 'retire');
    $('page').innerHTML = entete('Chasseurs sous permis', 'Le permis de chasse est délivré à vie. Son prix (' + esc(fmtS(d.params.prix_permis)) + ' par défaut) entre dans le coffre.',
      '<button class="btn plein" data-act="permis">+ Délivrer un permis</button>') +
      '<div class="chiffres"><div class="chiffre"><b>' + valides.length + '</b><small>permis valides</small></div><div class="chiffre"><b>' + esc(fmtS(d.chasseurs.reduce((t, c) => t + num(c.prix), 0))) + '</b><small>encaissés pour les permis</small></div>' + (d.chasseurs.length - valides.length ? '<div class="chiffre"><b>' + (d.chasseurs.length - valides.length) + '</b><small>permis retirés</small></div>' : '') + '</div>' +
      '<div class="filtres">' + [['valide', 'Valides'], ['retire', 'Retirés'], ['tous', 'Tous']].map(x => '<button data-act="filtre" data-k="cf" data-v="' + x[0] + '" class="' + (x[0] === f ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div>' +
      '<section class="bloc"><div style="padding:12px 16px 10px"><input id="cq" type="search" placeholder="Chercher un chasseur, un n° de permis…" value="' + esc(S.f.cq || '') + '"></div>' +
      (l.length ? '<div class="defile"><table><thead><tr><th>Permis</th><th>Chasseur</th><th>Délivré le</th><th>Par</th><th class="num">Payé</th><th>Statut</th><th></th></tr></thead><tbody>' + l.map(c =>
        '<tr' + (c.statut === 'retire' ? ' class="eteint"' : '') + '><td><span class="num-permis">' + esc(c.permis) + '</span></td><td><b>' + esc(c.nom) + '</b>' + (c.race ? ' <span class="meta">' + esc(c.race) + '</span>' : '') + (c.note ? '<br><span class="meta">' + esc(c.note) + '</span>' : '') + '</td>' +
        '<td>' + esc(fmtD(c.delivre_le)) + '</td><td class="meta">' + esc(c.delivre_par) + '</td><td class="num">' + esc(fmtS(c.prix)) + '</td>' +
        '<td>' + (c.statut === 'retire' ? '<span class="pastille retire" title="' + esc(c.motif) + '">Retiré</span><br><span class="meta">' + esc(c.motif) + '</span>' : '<span class="pastille ok">Valide à vie</span>') + '</td>' +
        '<td class="act"><button class="btn petit" data-act="voirPermis" data-id="' + esc(c.id) + '">Permis</button> <button class="btn petit" data-act="chasseur" data-id="' + esc(c.id) + '">Modifier</button>' + (admin ? ' <button class="btn petit' + (c.statut === 'retire' ? '' : ' danger') + '" data-act="statut" data-id="' + esc(c.id) + '">' + (c.statut === 'retire' ? 'Rétablir' : 'Retirer') + '</button>' : '') + '</td></tr>').join('') + '</tbody></table></div>'
        : vide(d.chasseurs.length ? 'Aucun chasseur ne correspond.' : 'Aucun permis délivré. Cliquez sur « + Délivrer un permis ».')) + '</section>';
    brancherRecherche('cq');
  };

  R.ressources = () => {
    const d = S.d, admin = d.moi.admin, q = normal(S.f.rq || ''), tout = d.ressources.filter(r => r.actif === '1');
    const l = tout.filter(r => !q || normal(r.nom + ' ' + r.categorie).indexOf(q) >= 0);
    const cats = [...new Set(l.map(r => r.categorie || 'Divers'))].sort((a, b) => a.localeCompare(b, 'fr'));
    const valeur = tout.reduce((t, r) => t + r.stock * r.prix_vente, 0), cout = tout.reduce((t, r) => t + r.stock * r.prix_achat, 0);
    const sansPrix = tout.filter(r => !r.prix_achat || !r.prix_vente).length;
    $('page').innerHTML = entete('Ressources de la compagnie', 'Ce que la compagnie de chasse achète et revend. Les prix d\'achat et de vente servent par défaut à chaque échange.',
      '<button class="btn cuir" data-act="echange" data-v="achat">Acheter</button><button class="btn vert" data-act="echange" data-v="vente">Vendre</button><button class="btn" data-act="inventaire">Inventaire</button><button class="btn plein" data-act="ressource">+ Ressource</button>') +
      '<div class="chiffres"><div class="chiffre"><b>' + fmtN(tout.reduce((t, r) => t + r.stock, 0)) + '</b><small>pièces en stock (' + tout.length + ' ressources)</small></div><div class="chiffre"><b>' + esc(fmtS(valeur)) + '</b><small>valeur au prix de vente</small></div><div class="chiffre"><b>' + esc(fmtS(valeur - cout)) + '</b><small>de marge possible sur le stock</small></div>' + (sansPrix ? '<div class="chiffre alerte"><b>' + sansPrix + '</b><small>ressource(s) sans prix d\'achat ou de vente</small></div>' : '') + '</div>' +
      '<section class="bloc"><div style="padding:12px 16px 10px"><input id="rq" type="search" placeholder="Chercher une ressource…" value="' + esc(S.f.rq || '') + '"></div>' +
      (l.length ? '<div class="defile"><table><thead><tr><th>Ressource</th><th class="num">Stock</th><th class="num">Prix d\'achat</th><th class="num">Prix de vente</th><th class="num">Marge / pièce</th><th class="num">Valeur du stock</th><th></th></tr></thead><tbody>' +
        cats.map(c => { const lc = l.filter(r => (r.categorie || 'Divers') === c).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
          return '<tr class="cat"><td colspan="7">' + esc(c) + ' <small>' + lc.length + '</small></td></tr>' + lc.map(r => '<tr><td><b>' + esc(r.nom) + '</b>' + (r.seuil > 0 && r.stock <= r.seuil ? ' <span class="pastille bas">stock bas</span>' : '') + (r.note ? '<br><span class="meta">' + esc(r.note) + '</span>' : '') + '</td>' +
            '<td class="num"><b>' + fmtN(r.stock) + '</b></td><td class="num">' + (r.prix_achat ? esc(fmtS(r.prix_achat)) : '<span class="meta">—</span>') + '</td><td class="num">' + (r.prix_vente ? esc(fmtS(r.prix_vente)) : '<span class="meta">—</span>') + '</td>' +
            '<td class="num">' + (r.prix_achat && r.prix_vente ? '<span class="' + (r.prix_vente >= r.prix_achat ? 'plus' : 'moins') + '">' + esc(fmtS(r.prix_vente - r.prix_achat)) + '</span>' : '<span class="meta">—</span>') + '</td><td class="num">' + esc(fmtS(r.stock * r.prix_vente)) + '</td>' +
            '<td class="act"><button class="btn petit" data-act="ressource" data-id="' + esc(r.id) + '">Modifier</button></td></tr>').join(''); }).join('') + '</tbody></table></div>'
        : vide(tout.length ? 'Aucune ressource ne correspond.' : 'Aucune ressource. Ajoutez-en avec « + Ressource ».')) + '</section>';
    brancherRecherche('rq');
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
      boutons: [{ t: 'Copier le texte', cls: 'gauche', f: async () => { try { await navigator.clipboard.writeText(textePermis(c)); toast('Texte du permis copié.'); } catch (e) { throw new Error('Copie impossible dans ce navigateur.'); } return false; } }, { t: 'Fermer' }] });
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
      '<div class="rang">' + champ('re-n', 'Nom', r && r.nom, 'maxlength="60"') + champ('re-c', 'Catégorie', r ? r.categorie : '', 'maxlength="40" list="re-cats" placeholder="Peaux, Viandes, Trophées…"') + '</div><datalist id="re-cats">' + cats.map(c => '<option value="' + esc(c) + '">').join('') + '</datalist>' +
      '<div class="rang">' + champ('re-pa', 'Prix d\'achat (l\'unité)', r ? r.prix_achat : 0, 'type="number" min="0" step="1"') + champ('re-pv', 'Prix de vente (l\'unité)', r ? r.prix_vente : 0, 'type="number" min="0" step="1"') + '</div>' +
      '<div class="rang">' + (r ? '' : champ('re-s', 'Stock de départ', 0, 'type="number" min="0" step="1"')) + champ('re-se', 'Seuil d\'alerte (stock bas)', r ? r.seuil : 0, 'type="number" min="0" step="1"') + '</div>' + zone('re-no', 'Note (facultatif)', r && r.note) +
      (r ? '<p class="aide">Pour changer le stock, passez par Acheter, Vendre ou Inventaire : chaque changement reste tracé.</p>' : ''),
      boutons: (r && S.d.moi.admin ? [{ t: 'Supprimer', cls: 'danger gauche', confirmer: 'Confirmer la suppression', f: async () => { maj(await api('supprimerRessource', { id })); toast('Ressource retirée.'); } }] : [])
        .concat([{ t: 'Annuler' }, { t: 'Enregistrer', cls: 'plein', f: async () => { maj(await api('enregistrerRessource', { id: r ? r.id : '', nom: val('re-n'), categorie: val('re-c'), prix_achat: val('re-pa'), prix_vente: val('re-pv'), stock: val('re-s'), seuil: val('re-se'), note: val('re-no') })); toast(r ? 'Ressource mise à jour.' : 'Ressource ajoutée.'); } }]) });
  }
  /** Achat ou vente de plusieurs ressources : le prix de la fiche est proposé, on peut le négocier. */
  function ouvrirEchange(sens) {
    const rs = S.d.ressources.filter(r => r.actif === '1').sort((a, b) => (a.categorie || '').localeCompare(b.categorie || '', 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    if (!rs.length) return toast('Ajoutez d\'abord des ressources.', true);
    const opts = '<option value="">— Ressource —</option>' + [...new Set(rs.map(r => r.categorie || 'Divers'))].map(c => '<optgroup label="' + esc(c) + '">' + rs.filter(r => (r.categorie || 'Divers') === c).map(r => '<option value="' + esc(r.id) + '">' + esc(r.nom) + ' (' + fmtN(r.stock) + ')</option>').join('') + '</optgroup>').join('');
    const ligne = () => '<tr><td><select class="e-r">' + opts + '</select></td><td style="width:110px"><input class="e-q" type="number" min="1" step="1" placeholder="Qté"></td><td style="width:130px"><input class="e-p" type="number" min="0" step="1" placeholder="Prix"></td><td class="num e-t" style="width:130px"></td><td style="width:44px"><button type="button" class="btn petit e-x" aria-label="Retirer la ligne">✕</button></td></tr>';
    fenetre({ titre: sens === 'achat' ? 'Acheter des ressources' : 'Vendre des ressources', large: true, html:
      champ('e-tiers', sens === 'achat' ? 'Acheté à (facultatif)' : 'Vendu à (facultatif)', '', 'maxlength="80"') +
      '<div class="defile" style="margin-top:12px"><table class="lignes-ech"><thead><tr><th>Ressource</th><th>Quantité</th><th>Prix l\'unité</th><th class="num">Total</th><th></th></tr></thead><tbody id="e-lignes">' + ligne() + '</tbody></table></div>' +
      '<button type="button" class="btn petit" id="e-plus" style="margin-top:8px">+ Une ligne</button>' +
      '<p class="total" id="e-total"></p>',
      ouvert: () => {
        const calc = () => { let t = 0;
          $('e-lignes').querySelectorAll('tr').forEach(tr => { const q = num(tr.querySelector('.e-q').value), p = num(tr.querySelector('.e-p').value); tr.querySelector('.e-t').textContent = q ? fmtS(q * p) : ''; t += q * p; });
          $('e-total').innerHTML = esc(fmtS(t)) + '<small>' + (sens === 'achat' ? 'sortira du coffre (reste ' + esc(fmtS(S.d.solde - t)) + ')' : 'entrera dans le coffre') + '</small>'; };
        $('e-lignes').addEventListener('change', e => { if (e.target.classList.contains('e-r')) { const r = res(e.target.value), tr = e.target.closest('tr'); if (r) { tr.querySelector('.e-p').value = sens === 'achat' ? r.prix_achat : r.prix_vente; if (sens === 'vente') tr.querySelector('.e-q').max = r.stock; tr.querySelector('.e-q').focus(); } } calc(); });
        $('e-lignes').addEventListener('input', calc);
        $('e-lignes').addEventListener('click', e => { if (e.target.closest('.e-x')) { const tb = $('e-lignes'); if (tb.rows.length > 1) e.target.closest('tr').remove(); else tb.querySelectorAll('input, select').forEach(x => { x.value = ''; }); calc(); } });
        $('e-plus').onclick = () => { $('e-lignes').insertAdjacentHTML('beforeend', ligne()); $('e-lignes').lastElementChild.querySelector('select').focus(); };
        calc();
      },
      boutons: [{ t: 'Annuler' }, { t: sens === 'achat' ? 'Acheter' : 'Vendre', cls: sens === 'achat' ? 'cuir' : 'vert', f: async () => {
        const lignes = [...$('e-lignes').querySelectorAll('tr')].map(tr => ({ id: tr.querySelector('.e-r').value, quantite: tr.querySelector('.e-q').value, prix: tr.querySelector('.e-p').value })).filter(l => l.id && num(l.quantite) > 0);
        maj(await api('echange', { sens, tiers: val('e-tiers'), lignes }));
        toast(sens === 'achat' ? 'Achat enregistré : stock et coffre à jour.' : 'Vente enregistrée : stock et coffre à jour.'); } }] });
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
  async function annuler(id, b) {
    const m = S.d.mouvements.find(x => x.id === id); if (!m) return;
    if (b.dataset.sur !== '1') { b.dataset.sur = '1'; b.textContent = 'Confirmer'; setTimeout(() => { if (b.isConnected) { b.dataset.sur = ''; b.textContent = 'Annuler'; } }, 4000); return; }
    try { maj(await api('annulerMouvement', { id })); toast('Mouvement annulé' + (m.groupe ? ' (avec tout son échange)' : '') + '.'); } catch (e) { toast(e.message, true); }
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
    else if (a === 'inventaire') ouvrirInventaire();
    else if (a === 'compte') ouvrirCompte(id);
    else if (a === 'reglages') ouvrirReglages();
    else if (a === 'mdp') ouvrirMdp();
    else if (a === 'deconnexion') deconnecter();
  });

  demarrer();
})();
