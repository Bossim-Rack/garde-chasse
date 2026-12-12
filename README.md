# Garde chasse

Registre d'Enorial, garde forestier. Trois parties :

- **Trésorerie** : chaque entrée et sortie du coffre (recettes, dépenses, ajustement du coffre).
- **Chasseurs** : les chasseurs sous permis. Le permis est délivré **à vie** et son prix entre dans le coffre.
- **Ressources** : le stock de la compagnie de chasse, avec un prix d'achat et un prix de vente par ressource. Acheter et vendre mettent à jour le stock et le coffre en même temps.

## Où sont les choses

- **Site** : dossier `docs/`, servi par GitHub Pages.
- **Serveur** : la branche **`garde-chasse`** du serveur Cloudflare **« tavernes »** (le même que la Confiserie, Méréva et Elgrim).
  Adresse : `https://tavernes.faillaise.workers.dev/garde-chasse`. Les données sont dans la base D1 « tavernes », tables `garde-chasse_lignes`, `garde-chasse_props` et `garde-chasse_cache`.
- **Code du serveur** : `serveur/Code.js`. Le dossier `palais-gourmandises` l'assemble avec les autres tavernes (voir son `api/applis.json`).

Au premier appel, la base se crée toute seule avec quelques ressources de départ (peaux, viandes, trophées, matériel), sans prix et sans stock.
Le premier compte est **Enorial** (administrateur) : il choisit son mot de passe à sa première connexion, puis crée les comptes des gardes dans l'onglet Comptes.

## Commandes

| Je modifie… | Commande |
|---|---|
| le serveur (`serveur/`) | `npm run api:publier` (republie tout le serveur des tavernes depuis `palais-gourmandises`) |
| le site (`docs/`) | `npm run site:publier` |

## Première mise en ligne

1. `npm run api:publier`
2. Sur GitHub, crée un dépôt vide `garde-chasse`, puis lance :
   `git init -b main && git remote add origin https://github.com/Bossim-Rack/garde-chasse.git && npm run site:publier`
3. Dans le dépôt : Settings, puis Pages, branche `main`, dossier `/docs`.
   Le site sera à l'adresse **https://bossim-rack.github.io/garde-chasse/**.
