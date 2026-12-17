# Quoter Plan B

Outil de métré sur plan, léger, pour Windows et macOS : ouvrez un plan PDF ou une image, définissez son échelle, puis mesurez longueurs et surfaces, rangées par groupes avec leurs totaux.

## Fonctions (lot 1)

- **Plans** : PDF multi-pages, PNG, JPG, GIF, BMP, WebP ; ajout par le bouton ou par glisser-déposer ; rotation par quart de tour.
- **Échelle par page** : par une cote connue (outil Échelle, `K`) ou par ratio pour un PDF (1:50, 1:100…) ; copie de l'échelle vers d'autres pages.
- **Mesures** : distance (`D`), longueur en polyligne (`L`), surface en polygone (`A`), rectangle (`R`), déductions dans une surface (`S`).
- **Murs** : groupe « Mur » avec une hauteur ; chaque longueur donne sa surface de mur, moins les portes et fenêtres saisies (nombre × largeur × hauteur).
- **Aides au tracé** : ortho 0/45/90° (`F8`, ou Maj maintenu), accrochage aux sommets existants et, sur un PDF vectoriel, aux coins, intersections et traits du plan (`F9`) ; Alt maintenu pour l'ignorer.
- **Édition** : déplacer une mesure ou ses sommets, double-clic sur un bord pour ajouter un sommet, `Suppr` pour retirer un sommet ou la mesure, annuler / rétablir.
- **Résultats** : groupes colorés, étiquettes par mesure, bulles sur le plan (`M`), totaux par groupe et par page, unités m / cm / mm.
- **Fichiers** : projet `.qpb` autonome (les plans sont embarqués), export CSV pour Excel.
- **Navigation** : molette pour zoomer (sous macOS : défilement à deux doigts pour se déplacer, pincement ou ⌘ + molette pour zoomer), clic milieu, Espace + glisser ou outil Main (`H`) pour se déplacer.

Le détail est dans [docs/specs.md](docs/specs.md) ; le choix des fonctions, dans [docs/analyse-quoterplan.md](docs/analyse-quoterplan.md).

## Installer

Les installeurs sont produits par GitHub Actions (workflow **Build**) : `.msi` / `.exe` pour Windows, `.dmg` universel (Apple Silicon et Intel) pour macOS.

L'application n'est pas signée par un certificat payant :

- **Windows** : SmartScreen peut avertir au premier lancement : « Informations complémentaires » › « Exécuter quand même ».
- **macOS** : au premier lancement, macOS refuse d'ouvrir l'app. Ouvrez Réglages système › Confidentialité et sécurité, puis « Ouvrir quand même » en bas de la page. Ou, dans un terminal : `xattr -dr com.apple.quarantine "/Applications/Quoter Plan B.app"`.

## Développer

Prérequis : Node 24, Rust stable ; sous Windows, Visual Studio Build Tools (C++) et WebView2 ; sous macOS, les Xcode Command Line Tools.

```sh
npm install
npm run tauri dev      # application de bureau
npm run dev            # front seul dans un navigateur (http://localhost:1420)
```

Contrôles :

```sh
npm run lint           # Biome
npm run typecheck
npm test               # tests unitaires (Vitest)
npm run test:e2e       # parcours dans Chromium et WebKit (Playwright)
```

Les plans de test se régénèrent avec `node scripts/make-fixtures.mjs`.

### Produire les installeurs

- Windows, en local : `npm run tauri build` (installeurs dans `src-tauri/target/release/bundle/`).
- macOS : seulement sur un Mac ou en CI. Poussez un tag `vX.Y.Z` : le workflow **Build** crée un brouillon de release GitHub avec les installeurs des deux systèmes. Un lancement manuel du workflow produit les mêmes fichiers en artefacts, sans release.

## Architecture

Application [Tauri 2](https://tauri.app) : le front React/TypeScript fait tout le travail, la coquille Rust ne fournit que fenêtre, dialogues et accès aux fichiers. Voir [docs/adr/0001-stack.md](docs/adr/0001-stack.md).

```
src/core/      calculs purs : géométrie, unités, échelle, modèle, rapport, fichier projet
src/plan/      chargement et rendu des plans (pdf.js, images)
src/editor/    vue (zoom, panoramique, rotation), tracé, accrochage, bulles
src/state/     état (Zustand), historique annuler/rétablir, commandes
src/ui/        barres, panneaux, dialogues
src/platform/  fichiers et fenêtre : Tauri ou navigateur
src-tauri/     coquille de bureau
```
