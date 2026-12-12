# Explorer Cyberpunk Megapolis

Depuis le menu, choisir **Explorer à pied**. Le personnage arrive sur le trottoir de l’avenue Ouest. La marche tranquille est active au départ du menu. Les liens d’arrivée directe gardent l’allure rapide. Appuyer sur **V** pour changer d’allure.

| Action | Commande |
| --- | --- |
| Marcher, regarder, courir | ZQSD ou WASD, souris ou flèches, Maj |
| Ouvrir les réglages, reprendre | O |
| S’asseoir, se relever, interagir | E lorsque l’invite apparaît |
| Sauter, retrouver le départ aérien | Espace, R |
| Changer d’heure, couper le son | T, M |
| Entrer ou sortir du mode photo | P |
| Déplacer la caméra, monter, descendre | ZQSD ou WASD, Espace, Ctrl |
| Avancer ou reculer de 30 minutes en photo | + ou − |
| Masquer les indications, enregistrer en PNG | H, Entrée |

En mode photo, l’avatar reste sur place et la ville continue de vivre. Quitter la photo restaure l’heure et le cadrage d’origine. Le jeu enregistre le contenu du canevas sans interface. La météo continue d’évoluer.

Dans **O → Promenade**, le circuit facultatif passe par le pied de l’escalier de l’appartement, le marché Hikari, Néon-Centre, Avenue Ouest, la fontaine, le parvis et le stade. On peut suivre le trottoir ou prendre la M2 vers Avenue Ouest. La flèche indique le prochain repère. Les destinations individuelles donnent un cap direct. Choisir « Sans repère » pour circuler librement.

## Images du jeu

| Avenue | Pluie |
| --- | --- |
| ![Départ à pied](tour-start.jpg) | ![Reflets sur la chaussée](tour-rain.jpg) |
| ![Carrefour à midi](tour-day.jpg) | ![Carrefour la nuit](tour-night.jpg) |

[Crépuscule](tour-dusk.jpg) · [Panorama](skyline-panorama.jpg) · [Réglages](tour-pause.jpg)

## Qualité et fonctionnement

| Profil | Rapport maximal entre pixels de rendu et pixels CSS en ville |
| --- | --- |
| Économie | 0,85 avec occlusion allégée et halo désactivé |
| Équilibré | 1,25 |
| Ultra | 1,75 avec détails plus lointains |
| Automatique | Départ à 1,25 et ajustement entre 0,75 et 1,5 |

Le jeu limite le rendu à la densité de l’écran. Le profil automatique mesure des fenêtres de trois secondes de jeu et diminue la résolution par pas de 0,125 sous 54 FPS. Il attend cinq fenêtres à plus de 59 FPS avant de remonter. Les effets de lumière diffus utilisent des buffers réduits sur les écrans denses. Le choix du profil est enregistré localement. Les huit autres mondes appliquent son plafond de résolution au chargement, dans la limite de leurs propres réglages. L’adaptation en continu et le menu de pause concernent la mégapole.

Chaque monde possède une fonction de création réutilisable et une phase de libération des ressources. Le cache partagé conserve jusqu’à 48 Mio estimés de textures décodées entre visites. Les ressources du monde actif peuvent dépasser ce budget. Une partie des chargements se fait par étapes, notamment le transfert de textures vers le GPU et la création des spectateurs proches. Les intérieurs et les modèles de base sont encore construits au chargement pour assurer les collisions et préparer les shaders.

Les reliefs de façade, les équipements des toits et les petits objets sont filtrés selon leur taille apparente et leur distance. Les secteurs visuels restent indépendants des surfaces physiques. Le calcul des reflets approche les enseignes par quatre sources voisines. Les ombres de contact au sol emploient des formes douces instanciées. La correction des appuis s’ajoute à l’animation et reste limitée aux faibles dénivelés. L’ambiance de la ville utilise des sons synthétisés, une atténuation par distance et un panoramique stéréo.

## Mesures sur Apple M5

Chrome headless avec accélération Metal, page de 1 440 × 900 pixels CSS et facteur d’écran 2. Pour la comparaison à résolution égale, le rapport de rendu est fixé à 1,75, soit 2 520 × 1 575 pixels pour la scène. Les effets diffus sont calculés séparément. Le test utilise le réglage automatique avec `?pr=1.75`. Le profil Ultra a un budget d’effets plus élevé.

| Vue | Version | FPS | Temps moyen | P95 par image | Thread principal | Triangles |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Carrefour | Initiale | 52,8 | 18,9 ms | 22,7 ms | 36,3 % | 2 030 651 |
| Carrefour | Rendu fixe | 60,0 | 16,7 ms | 17,9 ms | 26,0 % | 1 311 364 |
| Carrefour | Automatique | 60,0 | 16,7 ms | 18,1 ms | 28,0 % | 1 311 364 |
| Toit | Initiale | 49,0 | 20,4 ms | 23,0 ms | 35,0 % | 2 682 452 |
| Toit | Rendu fixe | 60,0 | 16,7 ms | 17,6 ms | 21,0 % | 1 278 220 |
| Toit | Automatique | 60,1 | 16,7 ms | 17,8 ms | 22,4 % | 1 278 220 |

Les deux vues reprennent les cadrages du diagnostic. La caméra du toit regarde surtout la terrasse. Le [contrôle panoramique](panorama.jsonl) de six secondes, orienté vers les tours à 175 m de hauteur, atteint 60,1 FPS avec 870 763 triangles. Le relevé initial durait quatre secondes par vue. Les nouvelles mesures donnent la médiane de trois passages de six secondes après 5,5 secondes de stabilisation. La moyenne par image est calculée à partir des FPS. Le P95 mesure le délai sous lequel s’achèvent 95 % des intervalles entre deux rappels d’animation. La charge correspond au temps passé dans les tâches du thread principal selon Chrome DevTools, divisé par la durée réelle du relevé. Les triangles sont relevés à la fin de chaque passage.

Les mesures à résolution fixe comptent 724 géométries et 814 textures WebGL sur les deux vues, avec 194 appels de dessin au carrefour et 150 sur le toit en médiane. Le profil automatique a utilisé des ratios de 1,25 à 1,5. Les valeurs sont propres à ces vues nocturnes et peuvent varier avec la météo, la foule, la température du Mac et les applications ouvertes. Les tests de performance et d’endurance ont eu lieu à des étapes différentes du développement.

[Relevés à résolution fixe](retina.jsonl) · [Relevés automatiques](auto.jsonl)

| Cadrage | Avant | Après |
| --- | --- | --- |
| Carrefour | [Image initiale](ref-carrefour.jpg) | [Image actuelle](bench-carrefour.jpg) |
| Terrasse | [Image initiale](ref-roof.jpg) | [Image actuelle](bench-roof.jpg) |

### Mémoire après les voyages

| Retour de Los Angeles | Tas JS | Buffers | Géométries WebGL | Textures WebGL | Programmes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Avant tout trajet | 119 Mio | 621 Mio | 722 | 816 | 211 |
| Premier | 124 Mio | 657 Mio | 722 | 791 | 223 |
| Deuxième | 127 Mio | 657 Mio | 722 | 791 | 225 |
| Cinquième | 126 Mio | 657 Mio | 722 | 816 | 218 |
| Dixième | 126 Mio | 657 Mio | 722 | 816 | 219 |

Le relevé initial sur deux allers-retours passait de 120 à 189 Mio de tas et de 653 à 947 Mio de buffers. Sur le nouveau parcours, les buffers restent à 657 Mio du premier au dixième retour. Chrome expose ici la mémoire de stockage des buffers via `Runtime.getHeapUsage.backingStorageSize`. Ce compteur ne mesure pas toute la mémoire graphique. Le test demande un ramasse-miettes avant chaque relevé et vérifie le contexte WebGL et le nombre de canevas. [Données des voyages](voyages.jsonl)

La [session continue](endurance.jsonl) de 1 804 secondes alterne carrefour, toit, avenue et appartement par périodes de 15 secondes à 1 060 × 595. Elle a démarré après les correctifs mémoire, avant les derniers ajouts de circulation, de promenade et de rendu. Le dernier relevé donne 121 Mio de tas, 622 Mio de buffers, 758 géométries, 772 textures, 209 programmes et un seul canevas. Aucun contexte perdu.

## Contrôles fonctionnels

- Les neuf mondes ont été ouverts dans le même onglet avec retour en ville, sans erreur JavaScript ou WebGL signalée. Le village a chargé le catalogue et les images de la galerie.
- Les contrôles de l’appartement (304) et des toits (33) sont passés. La fontaine, les rampes du parvis, les collisions automobiles et la ligne M2 ont aussi passé leurs scénarios.
- La simulation de rue vérifie huit voitures, huit véhicules aériens et seize passants. Les tests contrôlent les distances de sécurité, le redémarrage après un arrêt et les passages piétons.
- Le test de l’interface vérifie l’arrêt des images pendant la pause, les quatre profils, la météo, la caméra photo et le téléchargement PNG.

Ces tests ciblent Chrome sur la machine de développement. Ils ne couvrent pas les autres navigateurs ni chaque interaction de chaque monde.

## Reproduire les tests

Utiliser Chrome, Node.js et le module Playwright. Démarrer le serveur depuis la racine du projet dans un premier terminal.

```sh
python3 serve.py 8001
```

Dans un autre terminal, lancer les mesures séparément, sans autre test GPU en parallèle. Les captures sont écrites dans `scratch/`. Les modes de test acceptent la variable `MEGAPOLIS_URL` avec l’adresse de la page sans paramètres.

```sh
node tests/exploration.cjs bench
MEGAPOLIS_RATIO=1.75 node tests/exploration.cjs bench
MEGAPOLIS_RATIO=1.75 node tests/exploration.cjs skyline
node tests/exploration.cjs visibility
node tests/exploration.cjs walk
node tests/exploration.cjs tour
node tests/exploration.cjs scenes
node tests/exploration.cjs hops
node tests/exploration.cjs soak
```

Le parcours à pied utilise le contrôleur du jeu avec des pas de 50 ms et une circulation figée. Il a franchi 35 repères en 5 285 pas sans téléportation. Le test de la M2 couvre séparément l’entrée, les escaliers, les voyageurs, les sièges et le retour. Le test de visibilité compare les identifiants et les plages de géométrie des lots opaques aux résultats natifs de Three.js sur quatre caméras. Il a vérifié 400 lots cumulés et 16 899 instances visibles. La sélection personnalisée dépend de la version de Three.js fournie dans le dépôt. Utiliser `?nativebatch` pour la désactiver.

Pour les tests existants, installer aussi Playwright pour Python dans l’environnement de développement. Les commandes de diagnostic `?fps`, `?debug=mem`, `?pr=1`, `?nopost` et `?population=off` restent disponibles.

```sh
export MEGAPOLIS_URL=http://127.0.0.1:8001/index.html
export PLAYWRIGHT_CHANNEL=chrome
for test in tests/megapolis*.cjs
do
  node "$test"
done
python3 tests/megapolis_roofs.py
MEGAPOLIS_TRAVEL_TEST=1 python3 tests/megapolis_population.py
python3 tests/level7_integration.py
```
