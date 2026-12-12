# Intérieurs des huit autres cartes

La caméra réduit progressivement son recul et garde le cap pendant les rotations près des murs. Au marché, elle suit les rayons pour éviter les changements brusques de distance. Le rendu conserve davantage de détail sur le bois, les tapis et les tissus. En automatique, le moteur espace les mises à jour des ombres lointaines pour préserver la définition des objets proches.

## Mesures sur Apple M5

Chrome piloté par Playwright, profil automatique, fenêtre de 1 000 × 910 pixels CSS, densité simulée 2. Le personnage reste au même endroit et la caméra balaie environ 48° de chaque côté en 120 images. La colonne en centimètres indique le plus grand déplacement de la caméra entre deux images, mouvement normal de rotation compris. Le ratio de rendu relevé en fin de parcours est de 1,25 sur les huit cartes.

| Carte | Avant (cm) | Après (cm) | FPS après | ms/image |
|---|---:|---:|---:|---:|
| Los Angeles | 17,7 | 10,3 | 60,3 | 16,59 |
| Plage | 95,2 | 10,3 | 60,3 | 16,57 |
| Aéroport | 37,8 | 10,3 | 60,2 | 16,62 |
| Croisière | 17,7 | 10,3 | 60,2 | 16,60 |
| Shinto | 40,6 | 10,3 | 60,1 | 16,64 |
| Resort | 17,7 | 10,3 | 60,2 | 16,61 |
| Jungle (nuit) | — | 14,7 | 58,3 | 17,15 |
| Mégapole (appartement) | 100,2 | 15,9 | 60,1 | 16,65 |

Le campement de la jungle remplace un intérieur fermé. Le relevé initial de jour ne permet pas de comparaison avec le test de nuit, quand le mobilier est présent. La mesure initiale de la mégapole a été reprise dans l’appartement après avoir quitté le menu.

Les FPS mesurent la cadence moyenne des appels à `requestAnimationFrame` sur une courte rotation. Ces essais ne garantissent pas 60 FPS pendant toute une partie. Une série intermédiaire est descendue à 30 FPS, cadence aussi observée sur une page vide. Le tableau utilise la nouvelle série avec synchronisation normale. Le test affiche la cadence d’une page vide avant chaque carte pour repérer ce cas.

## Reproduire les essais

Avec Chrome et Playwright disponibles, démarrer `python3 serve.py 8001` si nécessaire, puis exécuter dans un autre terminal depuis la racine du projet.

```sh
node tests/interiorViews.cjs validation
SECOND_VIEW=1 node tests/interiorViews.cjs annexe
node tests/renderQuality.mjs
```

Pour isoler une carte, ajouter son identifiant après le nom de la série, par exemple `SECOND_VIEW=1 node tests/interiorViews.cjs marche city`. Les captures et mesures JSON sont dans `scratch/interiors-<série>/`. Les contrôles portent sur les erreurs du navigateur, la détection de l’intérieur, la résolution et les variations de position et d’orientation. La cadence est rapportée séparément.
