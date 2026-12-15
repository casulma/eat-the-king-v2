# Pipeline d'images (proposition)

État : depuis la livraison 1.1, le jeu a un rendu pixelisé écrit en code (palette de 25 couleurs,
tramage, sprites procéduraux avec ancres par emplacement, calque or). Voir `docs/DESIGN.md` § 6.
C'est la troisième voie décrite plus bas, poussée assez loin pour juger l'ambiance. Ce document
décrit comment passer à du vrai pixel art dessiné, et ce que ça coûte.

Ce que le rendu actuel ne fait pas : des images posées à la main. Les formes sont tracées par le
code puis réduites à la palette ; le résultat est cohérent et sale, mais moins lisible et moins
composé qu'un sprite dessiné pixel par pixel, et les animations sont des déformations simples.

## Cible

Pixel art sombre, dense, baroque, basse résolution (écran interne 480 × 270, glob d'environ
16 px), palette restreinte d'une vingtaine de couleurs, **or réservé à la grâce dorée**.

## Sprites modulaires et points d'ancrage

Le corps change sans cesse : on ne peut pas dessiner chaque combinaison. Avec 4 éléments et
4 emplacements il y a déjà 625 corps possibles, sans compter les dorés.

1. **Le glob** : une planche d'animation par état (repos, roule, marche, saut, chute, préparation,
   esquive, touché, mort).
2. **Ancres** : chaque image du glob porte 4 points (tête, bras, jambes, dos) avec position,
   angle et ordre d'affichage (devant ou derrière le corps). Dans Aseprite : un calque `anchors`
   avec un pixel de couleur codée par emplacement, extrait à l'export vers un JSON. Le rendu
   actuel fait déjà cela en miniature (`anchors` dans `drawPlayer`).
3. **Greffes** : un petit sprite par case de la table (élément × emplacement), avec son propre
   pivot et ses propres animations courtes (repos, attaque). Le sprite suit l'ancre de l'image
   courante du glob.
4. **Doré** : pas de second dessin. Un échange de palette à l'exécution (rampe d'os ou de chitine
   vers rampe d'or), plus quelques pixels scintillants. C'est aussi ce qui rendra le Roi « plus
   sombre » : même corps, autre rampe.
5. **Ennemis** : sprites classiques non modulaires, mêmes états que leur machine à états.

Chaîne : Aseprite → export en ligne de commande (planche PNG + JSON des images, des étiquettes et
des ancres) → atlas chargé par le rendu. La simulation ne change pas : elle ne connaît que des
boîtes.

## Qui dessine

Trois voies, de la plus sûre à la plus risquée :

- **Un pixel artiste** pour le glob, les greffes et le biome 1. C'est la seule voie qui garantit
  le niveau « dense, sale, baroque » visé.
- **Génération par IA puis reprise à la main** : utile pour explorer des silhouettes, des décors
  et des palettes. Les sorties ne sont pas du vrai pixel art (grille incohérente, couleurs hors
  palette, pas de cohérence d'une image à l'autre) : il faut réduire, requantifier sur la palette
  et redessiner.
- **Sprites écrits en code par Claude** (grilles de pixels dans des fichiers de données) : faisable
  tout de suite pour remplacer les rectangles par des silhouettes lisibles en 16 à 32 px, avec
  palette stricte. Suffisant pour un prototype qui a de l'allure, pas pour le rendu final.

## Limites, clairement

- **Je ne peux pas produire le niveau de finition des références.** Je peux écrire des sprites
  simples pixel par pixel et tout l'outillage (export, atlas, ancres, échange de palette), pas une
  direction artistique dense et animée à la main.
- **L'animation est le vrai coût**, pas l'image fixe. Chaque greffe doit rester lisible sur
  chaque image du glob ; les ancres réduisent le travail mais ne remplacent pas le réglage à l'œil.
- **Le modulaire se voit.** Des pièces attachées par ancres glissent et se chevauchent mal dans
  les poses extrêmes. Il faudra accepter un corps un peu « collé », ce qui sert plutôt le propos
  organique, ou redessiner des cas particuliers.
- **Canvas 2D** convient aux sprites et à l'échange de palette précalculé. Un éclairage dynamique,
  des déformations ou une écholocalisation plus riche demanderont un rendu WebGL (isolé dans
  `src/game/render.ts`, la simulation n'est pas touchée).
- **La combinatoire grandit vite.** Chaque nouvel élément ajoute 4 sprites de greffe animés. À
  10 éléments : 40 greffes. C'est le poste de production principal du jeu.

## Étape suivante proposée

Après validation des sensations : un essai borné, le glob et les 4 greffes actuelles en sprites
écrits en code avec ancres et palette, pour juger sur pièce avant d'engager un artiste.
