# Spécifications fonctionnelles

Quoter Plan B est un outil de métré sur plan, léger, pour Windows et macOS : on ouvre un plan (PDF ou image), on définit son échelle, puis on mesure des longueurs et des surfaces, rangées par groupes, avec totaux et export.

L'analyse de Quoter Plan qui fonde ce périmètre : [analyse-quoterplan.md](analyse-quoterplan.md).

## Vocabulaire

- **Projet** : un fichier `.qpb` qui contient les plans d'origine, les pages, les échelles, les groupes et les mesures.
- **Page** : une page d'un PDF, ou une image. Chaque page a sa rotation et son échelle.
- **Échelle** : rapport entre une unité du plan et une longueur réelle, propre à chaque page.
- **Groupe** : ensemble de mesures d'un même type (longueur ou surface), avec un nom et une couleur ; il couvre toutes les pages (« Carrelage », « Plinthes »).
- **Mesure** : un tracé sur une page, rattaché à un groupe, avec une étiquette facultative (« Chambre 1 »).
- **Déduction** : zone retirée d'une mesure de surface (trémie, poteau, îlot).

## Modèle

- Coordonnées des tracés en **unités du plan**, rotation 0 : points PDF (1/72 pouce) pour un PDF, pixels pour une image. La rotation de page ne modifie pas les points stockés.
- Échelle d'une page = **mètres réels par unité du plan**. Toutes les valeurs se calculent en mètres puis se convertissent à l'affichage.
- Un rectangle est stocké comme un polygone à 4 sommets : c'est un mode de tracé, pas un type d'objet.
- Surface nette = surface du polygone − surface de (union des déductions ∩ polygone).

## Lot 1 — MVP

Critères d'acceptation numérotés ; chacun a au moins un test (unitaire pour le calcul, e2e pour le parcours).

### Plans et navigation

- **CA1** Ouvrir un PDF (toutes ses pages) ou une image JPG, PNG, WebP, BMP ou GIF ; ajouter d'autres fichiers au projet ouvert. Chaque page apparaît dans la liste des pages avec son nom (`fichier - n°`), renommable et retirable.
- **CA2** Zoom à la molette centré sur le curseur, boutons zoom +/−, ajuster à la fenêtre, 100 %. Panoramique par l'outil main, le clic milieu ou Espace + glisser. Un PDF reste net à tout zoom.
- **CA3** Rotation d'une page par pas de 90° ; les mesures suivent le plan.

### Échelle

- **CA4** Calibrage : deux clics sur une cote connue, saisie de sa longueur réelle et de son unité (mm, cm, m). Une page sans échelle affiche un bandeau d'alerte et ses mesures valent « — ».
- **CA5** Pour un PDF, échelle par ratio : 1:1, 1:10, 1:20, 1:25, 1:50, 1:75, 1:100, 1:200, 1:250, 1:500, 1:1000 ou saisie libre. L'échelle courante s'affiche dans la barre d'état (ratio équivalent pour un PDF).
- **CA6** Appliquer l'échelle de la page courante à d'autres pages choisies.

### Outils de mesure

- **CA7** Distance : deux clics → longueur.
- **CA8** Longueur (polyligne) : clics successifs ; fin par double-clic, Entrée ou clic droit ; Retour arrière retire le dernier point ; Échap annule le tracé.
- **CA9** Surface (polygone) : clics successifs ; fermeture par clic sur le premier point, double-clic, Entrée ou clic droit, à partir de 3 points ; résultats : surface et périmètre.
- **CA10** Rectangle : deux coins opposés, alignés sur les axes de l'écran → surface et périmètre.
- **CA11** Déduction : sur une surface sélectionnée, tracé d'une déduction en polygone ou en rectangle. Hachurée sur le plan. Résultats : surface brute, déductions, surface nette. Une déduction qui déborde ou en chevauche une autre n'est comptée qu'une fois.
- **CA12** Ortho : Maj maintenu contraint le segment en cours à 0°, 45° ou 90° (repère de l'écran) ; une bascule (F8, barre d'état) l'active en permanence, Maj l'inverse alors.
- **CA13** Accrochage aux sommets des mesures existantes de la page (rayon de 10 px à l'écran), indiqué visuellement ; bascule dans la barre d'état, Alt maintenu l'ignore.
- **CA13 bis** Sur un PDF vectoriel, accrochage aux traits du plan (bascule « Plan », F9, active par défaut ; Alt maintenu l'ignore). Priorité : sommets des mesures, puis extrémités et intersections des traits (8 px), puis point le plus proche d'un trait (6 px). Les traits de moins de 4 px à l'écran (hachures, petits signes) sont ignorés. Avec l'ortho, le point se place à l'intersection de la direction contrainte avec un trait. Repère : carré pour une extrémité, croix pour une intersection, losange sur un trait, et trait visé surligné. Sans effet sur les images et les scans. Étude : `docs/analyse-accrochage.md`.

### Édition

- **CA14** Sélection d'une mesure (clic) ; déplacement d'un sommet ou de la mesure entière ; insertion d'un sommet (double-clic sur une arête) ; suppression d'un sommet (sommet sélectionné + Suppr, sans descendre sous le minimum) ; suppression de la mesure.
- **CA15** Annuler / rétablir (Ctrl+Z, Ctrl+Y ou Ctrl+Maj+Z ; Cmd sur Mac) pour toute modification du projet.

### Groupes et résultats

- **CA16** Groupes : créer, renommer, changer la couleur, masquer, supprimer (avec ses mesures, après confirmation). Les nouvelles mesures vont dans le groupe courant du bon type, créé d'office s'il n'existe pas. Étiquette éditable par mesure.
- **CA17** Bulles de mesure sur le plan (étiquette + valeur), toutes masquables par la touche M.
- **CA18** Volet Résultats : total par groupe sur tout le projet, détail par page puis par mesure. Un clic sur une mesure la sélectionne et centre la vue dessus (en changeant de page si besoin).
- **CA19** Unités d'affichage : m, cm ou mm, de 0 à 3 décimales ; surfaces en unité carrée ; virgule décimale.
- **CA20** Export CSV compatible Excel FR (UTF-8 avec BOM, séparateur `;`, virgule décimale) : une ligne par mesure (page, groupe, étiquette, type, longueur, surface brute, déductions, surface nette, unité), puis les totaux par groupe.

### Projet et application

- **CA21** Enregistrer, enregistrer sous, ouvrir un fichier `.qpb` (zip : `project.json` + fichiers d'origine). La réouverture restitue pages, rotations, échelles, groupes et mesures. Fermer ou ouvrir un autre projet avec des modifications non enregistrées demande confirmation.
- **CA22** Installeur Windows et `.dmg` macOS produits depuis le même code.

### Raccourcis (lot 1)

| Touche                            | Action                                  |
| --------------------------------- | --------------------------------------- |
| V                                 | Sélection                               |
| H                                 | Main (panoramique)                      |
| D                                 | Distance                                |
| L                                 | Longueur                                |
| A                                 | Surface                                 |
| R                                 | Rectangle                               |
| S                                 | Déduction (sur la surface sélectionnée) |
| K                                 | Calibrer l'échelle                      |
| M                                 | Afficher / masquer les bulles           |
| F8                                | Ortho permanent                         |
| F9                                | Accrochage aux traits du plan           |
| Maj (maintenu)                    | Ortho temporaire                        |
| Alt (maintenu)                    | Sans accrochage                         |
| Entrée / double-clic / clic droit | Terminer le tracé                       |
| Retour arrière                    | Retirer le dernier point du tracé       |
| Échap                             | Annuler le tracé, puis désélectionner   |
| Suppr                             | Supprimer la sélection                  |
| Ctrl/Cmd + Z, Y, S, O             | Annuler, rétablir, enregistrer, ouvrir  |
| Ctrl/Cmd + 0 / 1                  | Ajuster à la fenêtre / 100 %            |

## Lot 2

- Facteur de pente sur surfaces et longueurs (vue plan ou élévation ; %, °, ratio).
- **Fait — surfaces de murs.** Un groupe de longueurs peut porter une hauteur de mur (bouton « + Mur », 2,50 m par défaut ; champ vide : longueurs simples). Chaque longueur du groupe donne alors une surface brute (longueur × hauteur), moins ses ouvertures (nombre × largeur × hauteur ; préréglages porte 0,90 × 2,15 m et fenêtre 1,20 × 1,25 m), soit une surface nette jamais négative. Le total du groupe est en m² nets, le linéaire est rappelé à part. Export CSV : type « Mur », colonne Hauteur, ouvertures dans Déductions.
- Ouvertures sur une longueur (portion de linéaire retirée).
- Créer un périmètre à partir d'une surface.
- Ajustement automatique (redresser les segments presque horizontaux ou verticaux).
- TIFF (dont multi-pages) ; plage de pages à l'import d'un PDF.
- Export XLSX ; export PDF du plan annoté et du rapport.
- Copier / coller / dupliquer des mesures ; déplacement fin au clavier.
- Épaisseur de trait par groupe ; commentaire par mesure.
- Sauvegarde de secours automatique.
- Zoom sur zone ; parcourir les mesures d'un groupe.

## Lot 3 (plus tard)

Compteur, angle, arcs et cercles, surface automatique en un clic (`docs/analyse-accrochage.md`), unités impériales, DXF, vue d'ensemble miniature, luminosité/contraste, modèles de groupes.
