# CLAUDE.md — Quoter Plan B

Projet personnel : outil de métré sur plan (Tauri 2 + React/TypeScript). Pas de ticket ni de MR : travail direct sur `main`, commits au format conventional commits, en français.

## Repères

- Besoin et périmètre : `docs/specs.md` (critères CA1 à CA22) et `docs/analyse-quoterplan.md`.
- Choix techniques : `docs/adr/`.
- Code en anglais, interface et docs en français.

## Règles du code

- `src/core/` reste pur (aucun DOM, aucun import de React, Tauri ou pdf.js) et testé unitairement.
- Coordonnées des tracés en unités du plan à rotation 0 (points PDF ou pixels d'image) ; toute conversion écran passe par `src/editor/view.ts`.
- Toute modification du projet passe par `useEditor.getState().commit()` (ou `beginGesture` / `updateGesture` / `endGesture` pour un glisser) afin d'alimenter annuler / rétablir.
- Le code métier n'appelle jamais Tauri directement : `src/platform/` fournit une implémentation navigateur (dev, e2e) et une implémentation Tauri.
- Pas d'API web propre à Chromium : l'app tourne aussi dans WKWebView (macOS). Les e2e passent sous WebKit.

## Commandes

```sh
npm run lint && npm run typecheck && npm test   # rapide
npm run test:e2e                                 # Chromium + WebKit, build de production
npm run tauri dev                                # app de bureau
```
