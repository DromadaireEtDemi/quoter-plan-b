# ADR 0001 — Stack : Tauri 2 + TypeScript/React, rendu pdf.js, surcouche SVG

- Status : accepté
- Date : 2026-12-17
- Phase : cadrage

## Contexte

Quoter Plan B doit ouvrir des plans (PDF, images), calibrer une échelle et mesurer longueurs et surfaces. Contraintes :

- un seul code source pour Windows et macOS ;
- une application de bureau (fichiers locaux, pas de serveur) ;
- un rendu net des plans à fort zoom, et des centaines de mesures par page sans ralentir ;
- développé sur un poste Windows (Node 24, Visual Studio 2022 Build Tools et WebView2 présents, Rust absent), sans Mac sous la main a priori.

## Options étudiées

| Critère                     | **Tauri 2** (Rust + webview système)                            | **Electron** (Chromium embarqué)         | **Flutter desktop**                 | **Qt / PySide**      |
| --------------------------- | --------------------------------------------------------------- | ---------------------------------------- | ----------------------------------- | -------------------- |
| Source unique Win + Mac     | oui                                                             | oui                                      | oui                                 | oui                  |
| Taille de l'installeur      | ~5–15 Mo                                                        | ~90–120 Mo                               | ~25–40 Mo                           | ~60–100 Mo           |
| Mémoire au repos            | faible                                                          | élevée                                   | moyenne                             | moyenne              |
| Rendu PDF                   | pdf.js (JS)                                                     | pdf.js (JS)                              | pdfrx / PDFium (natif, à embarquer) | QtPdf (natif)        |
| Moteur de rendu             | WebView2 (Chromium) sous Windows, WKWebView (Safari) sous macOS | Chromium partout                         | Skia partout                        | natif                |
| Outillage à installer       | Rust (rustup)                                                   | rien de plus                             | SDK Flutter                         | Python + PyInstaller |
| Écosystème UI / géométrie   | npm (immense)                                                   | npm                                      | pub (plus restreint)                | PyPI                 |
| Build macOS depuis Windows  | non                                                             | non (dmg et signature : macOS seulement) | non                                 | non                  |
| Testable dans un navigateur | oui (le front est une app web)                                  | oui                                      | partiellement                       | non                  |

Aucune option ne produit un build macOS propre depuis Windows : il faut une machine macOS, en local ou en CI. Ce point ne départage pas.

## Décision

**Tauri 2**, front **TypeScript + React + Vite**, état **Zustand**, rendu des plans par **pdf.js** (`pdfjs-dist`) sur canvas, mesures dessinées en **SVG** par-dessus, dans le repère du plan.

Raisons :

1. **Léger** : installeur de quelques Mo, démarrage rapide, peu de mémoire. Cohérent avec un outil « light ».
2. **Le cœur est une application web pure.** Le Rust se limite à la coquille (fenêtre, menus, dialogues de fichiers, accès disque) via les plugins officiels ; presque aucun code Rust à écrire. Le front se développe et se teste dans un navigateur, et un repli vers Electron reste possible sans réécrire le front.
3. **pdf.js** est le moteur PDF le plus éprouvé en JS (celui de Firefox) ; il rend en vectoriel à la résolution voulue, donc net à tout zoom.
4. **SVG pour les mesures** : traits nets à tout zoom, détection du survol et du clic native, styles CSS. Suffisant pour quelques milliers de sommets par page.

### Organisation du code

```
src/
  core/       # TypeScript pur, sans DOM : géométrie, unités, échelle, modèle du projet. Testé unitairement.
  plan/       # chargement et rendu des pages (pdf.js, images), cache des rendus
  editor/     # viewport (zoom, pan), outils de tracé, surcouche SVG, accrochage, ortho
  ui/         # volets, barres d'outils, dialogues (React)
  platform/   # adaptateur fichiers : navigateur (dev, tests) et Tauri (app)
src-tauri/    # coquille Tauri (config, icônes, plugins dialog et fs)
```

Le code métier ne dépend jamais de Tauri directement : il passe par `platform/`, qui a une implémentation navigateur (dev, tests e2e) et une implémentation Tauri.

### Bibliothèques retenues

| Besoin                      | Bibliothèque                                                               | Pourquoi                                                      |
| --------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Rendu PDF                   | `pdfjs-dist`                                                               | référence, maintenu par Mozilla                               |
| Soustraction des déductions | `polyclip-ts`                                                              | booléens de polygones robustes (chevauchements, débordements) |
| Fichier projet (zip)        | `fflate`                                                                   | petit, rapide, sans dépendance                                |
| État                        | `zustand` (+ historique annuler/rétablir maison sur instantanés immuables) | simple, sans boilerplate                                      |
| Images TIFF (lot 2)         | `utif2`                                                                    | décodeur TIFF en JS                                           |
| Tests unitaires             | Vitest                                                                     | natif Vite                                                    |
| Tests e2e                   | Playwright, moteurs Chromium **et WebKit**                                 | WebKit approche WKWebView (macOS) depuis Windows              |

### Builds

- **Windows** : `npm run tauri build` en local → installeurs `.msi` et `.exe` (NSIS).
- **macOS** : CI sur runner macOS (`tauri-apps/tauri-action`) → `.dmg` universel (Apple Silicon + Intel). Signature ad hoc par défaut ; signature Developer ID et notarisation seulement si l'app est diffusée (compte Apple Developer payant).

## Conséquences

- Installer Rust (rustup, cible MSVC) sur le poste de dev, une fois.
- Deux moteurs web à couvrir : WebView2 (Chromium) sous Windows et WKWebView sous macOS. Les tests e2e tournent aussi sous WebKit, et on évite les API web propres à Chromium (File System Access, etc.) : les fichiers passent par `platform/`.
- pdf.js exige un moteur récent : macOS 13 minimum visé. À revoir si un Mac plus ancien doit être pris en charge (build « legacy » de pdf.js).
- Un build macOS exige un runner macOS (CI GitHub Actions, gratuit pour un dépôt public, décompté plus cher pour un dépôt privé ; sur GitLab.com, runners macOS réservés aux offres payantes) ou un Mac.
- Sans signature Apple, le premier lancement sur Mac passe par Réglages système › Confidentialité et sécurité › « Ouvrir quand même ».
