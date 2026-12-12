# Explorer les neuf mondes

Les neuf scènes Three.js partagent les quatre profils de rendu, le traitement des couleurs et le calcul des ombres. Chaque lieu conserve ses propres matériaux, ses ambiances et ses trajets. La promenade reste libre et pacifique.

## Caméra et textures en intérieur

La caméra se rapproche progressivement à l’entrée. Les murs, les sols et les grands meubles limitent son recul. Dans le marché, elle glisse le long des rayons. Les positions assise et allongée conservent leurs cadrages. La jungle applique ces réglages autour du campement, dont le mobilier apparaît la nuit.

En mode automatique, la résolution cible au moins 1,25 pixel de rendu par pixel CSS dans les intérieurs, dans la limite de la densité de l’écran. Le moteur peut réduire le coût des ombres lointaines et des effets. Les profils fixes et le paramètre de diagnostic `pr` restent prioritaires. Le [compte rendu des essais](interieurs.md) précise les conditions et les limites des mesures.

## Commandes

Appuyer sur **O** en jeu pour suspendre la simulation et ouvrir les réglages. Le profil choisi est mémorisé sur ce navigateur et suit les voyages. Le menu de la mégapole conserve aussi les commandes du [guide de promenade](../exploration/README.md).

| Profil | Rapport de pixels initial | Rendu |
|---|---:|---|
| Automatique | 1,25 | Ajuste la résolution par paliers entre 0,75 et 1,5 pour viser 60 FPS |
| Économie | 0,85 | Réduit les détails éloignés et la fréquence des ombres, désactive le halo |
| Équilibré | 1,25 | Conserve la résolution et les effets prévus pour le lieu |
| Ultra | 1,75 | Augmente la portée des détails et la résolution des effets |

Le rapport reste limité par la densité de l’écran. Le paramètre de diagnostic `?pr=1` fixe la résolution. En mode automatique, une moyenne sous 58 FPS pendant trois secondes réduit le rapport. Le moteur attend plusieurs périodes stables avant de le remonter. Quand le rapport descend à 0,875 ou moins, il suspend aussi l’occlusion ambiante. Les ombres proches suivent les mouvements de caméra, tandis que les cascades lointaines se renouvellent à tour de rôle.

**P** active la caméra photo et **H** masque le guide. Se déplacer avec ZQSD ou WASD, orienter la vue avec la souris ou les flèches, monter avec Espace et descendre avec Ctrl. Maj accélère le déplacement. Entrée enregistre une image PNG. Appuyer à nouveau sur **P** pour reprendre la promenade. Les touches + et − parcourent les ambiances disponibles. Le zoo garde son éclairage du matin. La plage et la Polynésie proposent aussi le coucher de soleil.

## Ce qui change

| Lieu | Détails à découvrir |
|---|---|
| Villa de Los Angeles | Éclairage plus local dans les pièces, reflets sur le tissu et les veines du marbre, lumière ondulante sur le carrelage de la piscine |
| Aéroport | Vitrages selon l’angle de vue, balisage séquentiel, rotation au décollage et ralentissement des voyageurs à l’approche du joueur |
| Zoo | Animaux qui interrompent leur pause pour observer le visiteur, feuillage au vent, rides sur les plans d’eau et détails des boutiques calculés à proximité |
| Japon | Rafales dans les pétales, brume, lueur variable et reflets des lanternes flottantes sur l’étang |
| Plage | Sable brillant au retrait de la vague, crêtes, écume et traînée lumineuse du soleil sur l’eau |
| Croisière | Reflets du ciel sur la houle, dorures éclairées, pauses et demi-tours progressifs des passagers |
| Jungle | Rayons entre les arbres, brume près de la cascade et embruns déportés par le vent |
| Polynésie | Lagon plus transparent près du rivage, absorption des couleurs en profondeur, lumière mobile sur les coraux et mouvement des palmes |
| Mégapole | Détails des bâtiments et quartiers lointains allégés, mêmes règles de qualité que les destinations |

Les reflets sont simulés par les matériaux et des effets locaux. La caméra initiale regarde désormais vers la villa, l’entrée du zoo, l’océan ou la promenade du navire. Le départ direct à la plage est décalé de 2,2 m pour dégager la vue devant le lampadaire.

| Villa de nuit | Aéroport |
|---|---|
| ![Piscine de la villa](la-photo.jpg) | ![Piste et balises](airport-photo.jpg) |
| Japon | Plage au coucher du soleil |
| ![Lanternes sur le bassin](shinto-photo.jpg) | ![Soleil sur le rivage](beach-photo.jpg) |
| Jungle | Polynésie |
| ![Cascade](jungle-photo.jpg) | ![Lagon](resort-photo.jpg) |

## Mesures sur Apple M5

Chrome piloté par Playwright, fenêtre de 1 440 × 900 pixels CSS, densité 2, profil automatique. Chaque destination démarre dans un contexte neuf. Le test attend 7,2 s après le chargement, puis mesure les intervalles entre rappels d’affichage pendant 6 s. Le p95 est le temps sous lequel se situent 95 % des intervalles. La colonne CPU indique le temps occupé du thread principal de Chrome mesuré par CDP, en pourcentage du temps écoulé. Les valeurs proches de 60 sont arrondies. Les résultats décrivent les vues testées, sans garantie de maintien sur toute la carte.

| Vue au départ | FPS avant | FPS après | p95 après en ms | CPU avant → après |
|---|---:|---:|---:|---:|
| Villa | 60,0 | 60,0 | 17,9 | 39,5 → 34,4 % |
| Aéroport | 60,1 | 60,1 | 17,4 | 28,4 → 21,2 % |
| Zoo | 45,8 | 60,0 | 18,5 | 100 → 36,9 % |
| Japon | 60,0 | 60,0 | 18,0 | 20,8 → 19,6 % |
| Plage | 45,3 | 60,0 | 17,5 | 100 → 30,2 % |
| Croisière | 60,0 | 60,1 | 18,1 | 49,9 → 39,2 % |
| Jungle | 60,1 | 60,1 | 17,8 | 10,4 → 23,6 % |
| Polynésie | 60,1 | 60,1 | 17,7 | 27,8 → 19,7 % |
| Mégapole, avenue Ouest | 52,5 | 52,4 | 23,9 | 35,2 → 35,4 % |

La vue de départ varie pour quatre lieux. Une [mesure complémentaire avec les anciens cadrages](cadrage-initial.jsonl) donne 60,1 FPS à la plage avec 35,9 % de temps CPU et 60,0 FPS au zoo avec 35,0 %. Le rapport de pixels a atteint 1,375 au zoo et à la villa pendant cette reprise. La hausse de temps CPU en jungle mérite un suivi. L’avenue reste sous la cible même à un rapport de 0,75. Sur trois passages, les médianes sont de 60,0 FPS au carrefour et 60,1 FPS sur les toits. Le nombre de triangles sur les toits reste inférieur à 1,19 million dans ces mesures.

Les fichiers [avant](avant.jsonl), [après](depart.jsonl) et [carrefour et toits](ville.jsonl) contiennent les mesures brutes. Les compteurs de triangles, textures et géométries sont des instantanés du moteur. La mémoire JS et les buffers CDP sont relevés après la séquence, sans forcer le ramasse-miettes. Ces valeurs ne mesurent pas la mémoire vidéo totale ni la stabilité à long terme. Le parcours des neuf mondes a gardé un seul canevas, sans perte de contexte WebGL. Au retour en ville après collecte, Chrome a rapporté 144 Mio de tas JS et 678 Mio de buffers.

## En déplacement

Le [test en mouvement](mouvement.jsonl) commence après quatre secondes. Il avance pendant 2,1 s puis fait pivoter la caméra à gauche et à droite, sur une fenêtre totale de six secondes. Ce trajet passe par les marches à la plage et l’entrée du zoo. La rotation peut révéler pour la première fois des matériaux ou des textures coûteux. Voici les FPS moyens observés, avec les essais supplémentaires lorsque le démarrage a été comparé.

| Carte | Premier passage | Reprise sans préparation | Reprise avec préparation |
|---|---:|---:|---:|
| Villa | 59,9 | — | — |
| Aéroport | 59,4 | — | — |
| Zoo | 59,0 | — | — |
| Japon | 53,7 | 59,9 | 59,9 |
| Plage | 56,8 | 57,9 | 58,4 |
| Croisière | 60,1 | — | — |
| Jungle | 57,4 | 59,9 | 58,8 |
| Polynésie | 57,5 | 54,3 | 59,1 |
| Mégapole | 54,9 | — | — |

La version retenue prépare les shaders avant l’entrée au Japon et en Polynésie. Dans ce dernier lieu, le délai mesuré entre la navigation et l’enregistrement de la scène est passé de 681 à 1 206 ms. Au Japon, il est passé de 351 à 464 ms. Le premier passage japonais précédait cette modification. Ces essais courts sont sensibles au cache du navigateur. Ils ne permettent pas d’isoler l’effet de la compilation. La plage et la jungle conservent le chargement à la demande, le surcoût mesuré de 320 et 388 ms n’ayant pas apporté de gain clair. La variable `MEGAPOLIS_COLD=1` du script permet de désactiver la préparation sur les cartes qui la proposent.

## Captures comparatives

| Comparaison | Avant | Après |
|---|---|---|
| Plage | ![Ancienne arrivée](beach-before.jpg) | ![Arrivée face à la mer](beach-after.jpg) |
| Croisière | ![Vue de la rambarde](cruise-before.jpg) | ![Vue du pont](cruise-after.jpg) |
| Japon | ![Ancien éclairage du temple](shinto-before.jpg) | ![Temple et allée](shinto-after.jpg) |
| Jungle | ![Ancienne clairière](jungle-before.jpg) | ![Lumière sous la canopée](jungle-after.jpg) |

## Reproduire les tests

Lancer `python3 serve.py 8001` à la racine du projet. Dans un second terminal avec Chrome et le module Node Playwright disponibles, exécuter les commandes séparément pour éviter que les tests se disputent le GPU.

```sh
node tests/renderQuality.mjs
node tests/worlds.cjs after
node tests/worlds.cjs reference beach zoo la
node tests/worlds.cjs motion
node tests/worlds.cjs controls
node tests/worlds.cjs ground
PLAYWRIGHT_CHANNEL=chrome node tests/exploration.cjs scenes
PLAYWRIGHT_CHANNEL=chrome node tests/exploration.cjs visibility
PLAYWRIGHT_CHANNEL=chrome node tests/exploration.cjs bench
```

Le script accepte les identifiants des cartes après le mode et écrit les captures dans `scratch/worlds-<mode>`. Les mesures initiales proviennent de la révision `014a1b7` avec le script de mesure ajouté. Le test de sol compare 150 sondages au lancer de rayon complet sur les marches, la promenade et le ponton. Le test de commandes simule le verrouillage de la souris, vérifie la suspension du rendu, le changement de profil, le vol photo, le masquage du guide et la sortie. Il vérifie aussi le téléchargement du PNG dans la villa.
