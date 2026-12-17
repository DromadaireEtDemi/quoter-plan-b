# Accrochage au dessin du plan et contours automatiques — faisabilité

Étude de faisabilité du 17/12/2026, sur pdfjs-dist 6.5.438, avec des prototypes hors dépôt (Node, puis Playwright Chromium et WebKit). Jeu réel : les 12 planches 42 × 30 in (3024 × 2160 pt, export Revit) des plans de référence du NIST (https://nist.gov/document/nistreferencebuildingplumbingmodelsarchitecturaldrawings).

## Mesures

| Mesure                                                            | Résultat                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Segments extraits (12 pages)                                      | 2 009 à 56 450 par page, 241 k au total ; 13 à 23 % de doublons sur les pages denses ; aucun calque (OCG) ; texte en vrai texte (294 `showText` p. 5), donc absent des tracés                                                                                                              |
| Page 5 (239 k opérateurs), Chromium / WebKit                      | `getOperatorList` 278 / 430 ms dans le worker pdf.js (blocage max du fil principal 22 ms) ; puis extraction 40 / 16 ms, dédoublonnage 29 / 31 ms, index 13 / 15 ms : **≈ 60-80 ms sur le fil principal, une fois par page**. Pour comparaison, le rendu d'aperçu actuel coûte 410 / 665 ms |
| Mémoire page 5                                                    | 42 355 segments : 1,3 Mo (Float64Array) + 1,6 Mo d'index Flatbush                                                                                                                                                                                                                          |
| Requête d'accrochage (extrémité > intersection > point sur trait) | 6 à 27 µs avec Flatbush ; **≈ 0,2 ms en balayage linéaire** sans index : tient dans un `pointermove`                                                                                                                                                                                       |
| Pertinence (curseur à ± 4 px d'un mur, page 5)                    | tombe sur le trait visé : 39 % à 100 %, 54 % à 200 %, 71 % à 400 % ; filtré (traits < 4 px écran ignorés, sommets internes d'arcs exclus, rayons 8/6 px) : 44 / 58 / 74 %. Le reste part surtout sur un coin à moins de 8 px ou sur l'autre face d'un mur double                           |
| Surface auto, fenêtre 2048² px à 2 px/pt                          | rendu pdf.js 201 / 350 ms, `getImageData` 14 / 20 ms, remplissage 19 / 30 ms, contour 27 / 53 ms, simplification 2-3 ms. Masque tracé depuis les segments vectoriels : 10-13 ms au lieu du rendu                                                                                           |
| Précision surface auto                                            | contour raster brut **sous-estimé de 0,7 à 2,6 %** face au contour recalé sur les coins vectoriels (biais ≈ demi-épaisseur de trait, presque indépendant de la résolution : 1,04 % à 1 px/pt, 1,10 % à 2 px/pt) ; 88 à 98 % des sommets se recalent                                        |
| Fuites                                                            | 2 pièces sur 3 testées débordent par une baie sans porte (séjour → entrée → cuisine) ; les arcs de porte et les lignes de rappel d'annotation font barrière. **Une ligne de fermeture tracée suffit** : séjour 1/8" = 6 sommets, 22,8 m²                                                   |

## 1. Accrochage aux traits du plan

**PDF vectoriel — approches.** (a) Extraire les segments de `page.getOperatorList()` et accrocher en géométrie : précis, rapide. (b) Accrocher aux pixels sombres du rendu : imprécis, dépend du zoom. **Retenu : (a).**

Format vérifié dans `node_modules/pdfjs-dist` : `OPS.constructPath` (91) porte `[opDePeinture, [Float32Array | null], minMax]` ; le tampon enchaîne des codes `DrawOPS` (`moveTo` 0 + 2 nombres, `lineTo` 1 + 2, `curveTo` 2 + 6, `quadraticCurveTo` 3 + 4, `closePath` 4). `re`, `v` et `y` y sont déjà ramenés à des lignes et à `curveTo`. Les coordonnées sont en espace utilisateur : il faut tenir la CTM (`save`/`restore`, `transform`, `paintFormXObjectBegin` avec sa matrice et `paintFormXObjectEnd`), composée avec `viewport.transform` à l'échelle 1, qui inclut /Rotate : on obtient les unités du plan. L'optimiseur pdf.js fusionne déjà `save/transform/constructPath/restore` en recalculant les points. On ignore `endPath` (chemin de découpe) et les remplissages blancs (masques derrière le texte : 1 043 arêtes p. 5). Les Bézier sont aplaties en 1 à 64 segments, et leurs sommets internes ne sont pas proposés comme extrémités. Les doublons sont retirés.

**Filtrage.** Le texte n'est pas dans les tracés, sauf polices SHX exportées en traits et Type3. Les hachures en motif (`TilingPattern`) ne produisent aucun segment. Les hachures tracées se neutralisent par un filtre de longueur à l'écran (< 4 px ignorés, donc actives une fois zoomé) et, si le PDF a des calques, par OCG (`beginMarkedContentProps "OC"` + `getOptionalContentConfig()`, pour respecter les calques masqués). L'épaisseur ne discrimine pas : 89 % des segments de la p. 5, murs compris, sont à 0,24 pt.

**Index.** Le balayage linéaire (0,2 ms) suffit pour la v1 sans dépendance. **Flatbush** (ISC, ≈ 6 Ko gzip, statique, données en `ArrayBuffer` transférable) est à ajouter si une page dépasse ~200 k segments. RBush (dynamique) est inutile : le plan ne change pas.

**Où calculer.** Fil principal, à la demande (premier tracé avec l'accrochage au plan actif), avec un cache par `documentId:pageIndex` vidé par `closeAllDocuments`. Si les 60-80 ms gênent, on garde le parcours sur le fil principal (l'op list y est déjà), on passe le dédoublonnage et l'index dans un Worker en transférant le `Float64Array`, et on reconstruit l'index avec `Flatbush.from`.

**Fichiers.** Nouveau `src/plan/planSegments.ts` (extraction + cache, dépend de pdf.js). Nouveau `src/core/snap.ts`, pur et testé (coins, intersections, point sur trait, priorités). `src/core/geometry.ts` (`segmentIntersection`). `src/editor/Editor.tsx` (`resolvePoint`, `Cursor.kind`, repères dans `OverlayLayer`). `src/state/store.ts` (bascule `snapPlan`). `src/ui/StatusBar.tsx`, `src/App.tsx` (raccourci), `src/styles.css`. `scripts/make-fixtures.mjs` (PDF avec transformations, XObject et courbes). `docs/specs.md` (nouveau CA, l'accrochage vectoriel est aujourd'hui en lot 3), ADR des dépendances.

**Effort : 4 à 5 j** (extraction + tests 2 j, cœur d'accrochage 1 j, intégration UX + e2e Chromium/WebKit 1,5-2 j).

**Risques.** Le format de l'op list n'est pas une API publique : version épinglée et test unitaire sur fixture pour détecter un changement à la montée de version. Accrochage « collant » sur plans denses (voir pertinence). Texte SHX en traits. Le cache d'op list pdf.js reste en mémoire (clé distincte du rendu). Float32 : précision ~10⁻⁴ pt, sans effet.

**Images et PDF scannés.** (a) Accrochage local au « centre d'encre » : pixels sombres dans le rayon autour du curseur, sur l'image en résolution native. 2-3 j, précision ≈ 1 px de scan (13 mm à 200 dpi et 1:100). (b) Vectoriser la planche (Hough/LSD) puis réutiliser l'accrochage vectoriel : demande OpenCV.js (`@techstark/opencv-js`, 14,7 Mo décompressé) pour des traits cassés sur scan, 3-5 j. **À différer** : la surface auto apporte plus sur ces plans.

## 2. Surface automatique (un clic dans la pièce)

**Approches.** (a) Remplissage (flood fill) sur une fenêtre rastérisée autour du clic, puis contour et simplification : marche pour PDF vectoriel, scan et image. (b) Faces planaires du graphe des segments (nœuds aux intersections, face qui contient le clic) : géométrie exacte, mais 8-12 j, fragile aux micro-écarts et aux arcs, et fuit aussi par les baies. (c) Opportuniste : clic dans un chemin vectoriel fermé (polygones de pièces de certains exports, absents ici) : 1 j.

**Retenu : (a), en hybride.**

- Masque : pour un PDF vectoriel, tracé depuis les segments extraits (traits droits pleins seulement, sans arcs de porte, pointillés ni texte). C'est 10 ms contre 200-350 ms de rendu, et on choisit ce qui fait barrière. Pour une image, recadrage natif autour du clic. Pour un PDF scanné, rendu pdf.js de la fenêtre.
- Résolution : 4 px/pt, plafonnée à une fenêtre de 2048-4096 px.
- Remplissage scanline maison (~30 lignes : aucune lib tenue ne convient ; `magic-wand-tool` date de 2022 et compare à la couleur du germe).
- Contour : `d3-contour`, marching squares sur la boîte englobante du masque, anneau extérieur seul, si bien que texte et mobilier isolé n'y entrent pas.
- Simplification : `simplify-js`, tolérance 1 px.
- Recalage des sommets sur les coins vectoriels (rayon 3 px de rendu), qui corrige le biais de 0,7-2,6 %.
- Résultat : une mesure de surface ordinaire, sans changement de modèle.

**Libs.** `d3-contour` 2,3 Ko gzip (+ fonctions de `d3-array`), `simplify-js` 1,1 Ko gzip. OpenCV.js écarté (≈ 10 Mo pour un installeur Tauri de 5-15 Mo).

**Fichiers.** Nouveaux `src/core/autoArea.ts` (remplissage, contour, simplification sur un `Uint8Array`, pur et testé) et `src/plan/rasterWindow.ts` (masque vectoriel, recadrage d'image, rendu de fenêtre). `src/editor/Editor.tsx` (outil, aperçu, lignes de fermeture). `src/state/store.ts` (`ToolId`). `src/ui/Toolbar.tsx`. `docs/specs.md`. `package.json`.

**Effort : 5 à 7 j.** v1 (clic, aperçu, refus si la zone touche le bord de la fenêtre) 3-4 j ; lignes de fermeture, recalage vectoriel, e2e 2-3 j.

**Risques.** Fuites par les baies, quasi systématiques en logement : sans lignes de fermeture, l'outil déçoit. Lignes de rappel et cotes qui coupent une pièce. Mobilier adossé aux murs (plans de travail) retiré de la surface. Arc de porte compté comme mur si le masque vient du rendu (scans). Sur image, biais de demi-épaisseur non corrigé, ≈ 1-2,5 %.

## UX

- **Bascule.** Bouton « Plan » à côté d'« Accrochage » dans la barre d'état, raccourci F9 (F8 est pris). Alt maintenu coupe tout accrochage, comme aujourd'hui (CA13).
- **Priorités.** Sommets des mesures (CA13), puis coins du plan (extrémités, intersections, rayon 8 px), puis point sur un trait (6 px). Avec Ortho ou Maj, on accroche à l'intersection du rayon contraint avec les traits du plan, et non au point libre.
- **Retour visuel.** Repère par nature (carré = extrémité, croix = intersection, losange = sur le trait) et trait visé surligné dans `OverlayLayer`. Plus tard, Tab pour passer au candidat suivant, à la manière de la CAO.
- **Surface auto.** Aperçu du polygone avant validation (clic ou Entrée valide, Échap annule). Message si la zone n'est pas fermée. Lignes de fermeture tracées par Maj + glisser dans l'outil, gardées pour la page.

## Plan par phases

1. **Accrochage vectoriel aux coins et traits, PDF** : extraction, balayage linéaire, bascule, repères. 4-5 j.
2. **Surface auto v1** : masque vectoriel (PDF) ou image native, aperçu, refus des zones ouvertes. 3-4 j.
3. **Lignes de fermeture + recalage des sommets sur le vectoriel**, puis « périmètre depuis une surface » (lot 2) pour les plinthes. 2-3 j.
4. **Optionnel** : Flatbush si une page dépasse ~200 k segments (0,5 j) ; extraction en Worker (1 j) ; accrochage « centre d'encre » sur images (2-3 j) ; filtre par calque OCG (1 j).
5. **Plus tard** : fermeture automatique des baies ≤ X m (seuil en mètres via l'échelle), sélection d'une chaîne de traits en longueur, faces planaires.
