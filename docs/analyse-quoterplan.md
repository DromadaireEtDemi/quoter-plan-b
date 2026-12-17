# Analyse de Quoter Plan : fonctions de mesure

Source : aide en ligne officielle (`https://www.quoterplan.com/fr/aide/…`) et page fonctionnalités (`https://www.quoterplan.com/fr/fonctionnalites/`), lues le 17/12/2026. Périmètre : échelle, longueurs/distances, surfaces. Le reste est listé en fin de document comme hors périmètre.

Colonne **Quoter Plan B** : `L1` = lot 1 (MVP), `L2` = lot 2, `L3` = plus tard, `—` = pas prévu.

## 1. Plans et pages

| Fonction Quoter Plan      | Détail                                                                             | Quoter Plan B                                         |
| ------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Import PDF                | Vectoriel, multi-pages, plage de pages (« 5-8, 11 »), plusieurs fichiers à la fois | L1 (toutes les pages ; plage en L2)                   |
| Import images             | BMP, PNG, TIF/TIFF, JPG, GIF                                                       | L1 (JPG, PNG, WebP, BMP, GIF) ; TIFF en L2            |
| DWG / DXF                 | Cité dans le lexique, import non documenté                                         | — (DXF éventuellement L3)                             |
| Résolution d'import PDF   | 172 ppp par défaut, 150–300                                                        | Sans objet : rendu vectoriel à la volée selon le zoom |
| Couleur / niveaux de gris | Conversion à l'import                                                              | L3 (filtre d'affichage)                               |
| Projet                    | Regroupe pages, groupes, rapport                                                   | L1 (fichier projet unique)                            |
| Onglet Plans              | Liste, propriétés, renommer, exclure, dupliquer une page                           | L1 liste + renommer + retirer ; dupliquer en L3       |
| Rotation 90°, miroir      | Par page                                                                           | L1 rotation ; miroir —                                |
| Luminosité / contraste    | Par page                                                                           | L3                                                    |

## 2. Échelle

| Fonction                             | Détail                                                                           | Quoter Plan B                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Une échelle par plan (page)          | Fenêtre ouverte d'office au 1er affichage ; mesures « non valides » sans échelle | L1 (bandeau d'alerte tant que la page n'est pas calibrée)                         |
| Ajustement manuel                    | 2 clics sur une cote connue, saisie de la valeur réelle                          | L1                                                                                |
| Échelle prédéfinie métrique          | Ratio 1:50, 1:100…                                                               | L1 pour les PDF (taille physique connue) ; images : seulement si le DPI est connu |
| Échelle impériale / ingénierie       | ¼" = 1'0", 1" = 40'                                                              | L3                                                                                |
| Avertissement d'intégrité            | Vérifier avec l'outil Distance (PDF redimensionné)                               | L1 (rappel dans la fenêtre d'échelle)                                             |
| Échelles X/Y distinctes              | Non                                                                              | —                                                                                 |
| Copier l'échelle vers d'autres pages | Non documenté                                                                    | L1 (plans d'un même jeu)                                                          |

## 3. Outils de mesure

Convention Quoter Plan : clic gauche pose un point, clic droit termine.

| Outil                           | Comportement                                                                                     | Résultats                                            | Quoter Plan B                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | ---------------------------------------------- |
| **Distance**                    | Segment unique, glisser ou 2 clics                                                               | Longueur                                             | L1                                             |
| **Périmètre** (polyligne)       | Clics successifs, clic droit pour finir                                                          | Longueur totale                                      | L1                                             |
| **Surface** (polygone)          | Clic sur chaque coin, clic droit ferme                                                           | Surface, périmètre                                   | L1                                             |
| Surface rectangle               | Étirement coin à coin (Surface, Périmètre, Déduction)                                            | idem                                                 | L1                                             |
| **Déduction**                   | Tracée dans une surface (touche S), polygone ou rectangle, hachurée ; édition (E), dupliquer (D) | Surface brute, déductions, surface nette, périmètres | L1                                             |
| **Ouverture** sur périmètre     | Retire une portion de linéaire (touche O), hauteur d'ouverture (H)                               | Longueur sans ouvertures, nb d'ouvertures            | L2                                             |
| Montée / descente               | Ajoute une dimension verticale à un périmètre (R)                                                | Longueur + Z                                         | L3                                             |
| **Facteur de pente**            | Surface, Périmètre, Distance ; vue plan ou élévation ; %, °, x/12 ; option noues/arêtes          | Surface et longueurs réelles                         | L2                                             |
| Hauteur de mur / surface de mur | Via les extensions (estimation)                                                                  | Surface verticale                                    | L2 (hauteur sur une longueur ⇒ surface de mur) |
| Périmètre depuis une surface    | Touche P                                                                                         | Linéaire                                             | L2                                             |
| Agrandir / réduire une surface  | Shift + / Shift −                                                                                | —                                                    | L3 (décalage)                                  |
| Compteur                        | Points, formes, texte                                                                            | Nombre                                               | L3 (hors surface/longueur)                     |
| Angle                           | 3 clics                                                                                          | Degrés ou x/12                                       | L3                                             |
| Cercle, arc                     | Absents de Quoter Plan                                                                           | —                                                    | L3                                             |

## 4. Aides au tracé et édition

| Fonction                     | Détail                                                                                            | Quoter Plan B                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Ortho**                    | 0°, 45°, 90° à ± 5° ; mode Auto (Ctrl désactive) ou Manuel (Ctrl active) ; marqueur d'angle droit | L1 (Maj maintenu + bascule)                                      |
| Ajustement automatique       | Redresse les segments proches de l'horizontale/verticale (A, Ctrl + clic droit)                   | L2                                                               |
| Accrochage (snap)            | Absent de Quoter Plan                                                                             | L1 sur les sommets existants ; L3 sur le dessin vectoriel du PDF |
| Points d'ancrage             | Glisser les sommets après tracé                                                                   | L1                                                               |
| Insérer / supprimer un point | I / X                                                                                             | L1                                                               |
| Déplacement fin              | Ctrl + flèches                                                                                    | L2                                                               |
| Copier, coller, dupliquer    | Ctrl+C/V                                                                                          | L2                                                               |
| Annuler / rétablir           | Ctrl+Z / Ctrl+Y                                                                                   | L1                                                               |
| Sauvegarde de secours auto   | Oui                                                                                               | L2                                                               |

## 5. Organisation et affichage des résultats

| Fonction                                           | Détail                                                                          | Quoter Plan B                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| **Groupes**                                        | Objets de même nature et paramètres (nom, couleur, pente…), sur plusieurs pages | L1                                             |
| **Étiquettes**                                     | Sous-division d'un groupe (« Chambre 1 », « Chambre 2 »)                        | L1 (nom de la mesure)                          |
| Calques                                            | Par page, visibilité, opacité, ordre                                            | — (les groupes suffisent)                      |
| Couleur, épaisseur de trait, motifs de remplissage | Par groupe                                                                      | L1 couleur + opacité ; épaisseur L2 ; motifs — |
| **Bulles de mesure**                               | Affichées sur le plan, masquables (M)                                           | L1                                             |
| Commentaire par objet                              | Texte libre                                                                     | L2                                             |
| Modèles de groupe                                  | Réutilisables entre projets                                                     | L3                                             |
| Volet Groupes                                      | Localiser, zoomer, renommer, supprimer, visibilité                              | L1                                             |
| Parcourir les occurrences                          | ] [ et Ctrl ] [                                                                 | L2                                             |

## 6. Rapport et export

| Fonction                           | Détail                                                           | Quoter Plan B                              |
| ---------------------------------- | ---------------------------------------------------------------- | ------------------------------------------ |
| Rapport de métré                   | Par plans, par groupes, par calques ; cases pour inclure/exclure | L1 : par groupe et par page, dans un volet |
| Unités de sortie, précision        | Métrique / impérial, précision au choix                          | L1 métrique (mm, cm, m) + décimales        |
| Export Excel                       | Par plans, groupes ou calques                                    | L1 CSV compatible Excel FR ; XLSX en L2    |
| Export PDF du rapport, XML, HTML   | —                                                                | L2 PDF ; reste —                           |
| Export / impression du plan annoté | Page courante ou plusieurs                                       | L2 (PDF annoté)                            |

## 7. Navigation

| Fonction                                       | Détail                            | Quoter Plan B                                          |
| ---------------------------------------------- | --------------------------------- | ------------------------------------------------------ |
| Zoom molette, +/−, ajuster à la fenêtre, 100 % | 10 % à 300 % dans la barre d'état | L1 (zoom centré sur le curseur, bien au-delà de 300 %) |
| Zoom sur sélection / zone                      | Rectangle                         | L2                                                     |
| Panoramique                                    | Outil main                        | L1 (outil main, clic milieu, Espace + glisser)         |
| Vue d'ensemble (miniature + rectangle rouge)   | Volet Navigation                  | L3                                                     |
| Qualité d'image basse / haute                  | Vitesse                           | Sans objet (rendu progressif)                          |

## 8. Hors périmètre

Estimation et prix, extensions et formules, rapports d'estimation et de devis, taxes, notes et marquage de zones, multi-utilisateur, licence. Aucune comparaison de révisions dans Quoter Plan.

## 9. Ce que Quoter Plan B fera mieux ou autrement

- **Rendu vectoriel à la volée** : pas de résolution fixée à l'import, le plan reste net à tout niveau de zoom.
- **Accrochage aux sommets** des autres mesures, absent de Quoter Plan : deux pièces voisines partagent leur cloison sans écart.
- **Déductions robustes** : soustraction géométrique réelle (une déduction qui dépasse ou en chevauche une autre n'est comptée qu'une fois).
- **Fichier projet autonome** : le plan est embarqué dans le fichier, qui se déplace ou s'envoie sans lien cassé.
