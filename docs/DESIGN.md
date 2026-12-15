# Eat the King — document de design

Document de référence. Il décrit la vision (issue du brief de Lucas), puis ce qui est réellement
implémenté, puis ce qui reste à trancher. Quand le code et ce document divergent, on corrige l'un
des deux dans le même commit.

## 1. Vision

Roguelite d'action-plateforme en 2D, sombre et organique.

| Référence | Ce qu'on en retient |
| --- | --- |
| Blasphemous | combat exigeant, pixel art dense et sale (pas un trait propre) |
| Smash Bros | fluidité des déplacements |
| Spore | le corps qui se construit |
| Dead Cells | structure en runs |

On ne copie aucun élément reconnaissable de ces jeux.

### Prémisse

Le joueur est un **glob** : une boule consciente qui croupit depuis des siècles sans pouvoir agir.

> « Vous croupissez ici depuis des siècles. Vous êtes conscient, mais vous ne pouvez rien faire.
> Mais un jour, une opportunité s'offre à vous. »

Une créature tombe du ciel, meurt, et libère les deux premiers éléments organiques.

La planète est gouvernée par un **Roi touché par la grâce dorée**. Le but : le tuer et le manger.

Le Roi est **immense et noir** : une masse trop grande pour sa salle, un long cou, des lambeaux
d'ailes, dont on ne distingue que des arêtes. Seul l'or de la grâce le fissure et le couronne.

## 2. Mécanique centrale : la greffe

- Le glob **mange** les ennemis tués. Chaque cadavre mangé a une **chance**, jamais une certitude,
  de donner un **élément organique**.
- Les éléments se greffent **uniquement dans une cuve**. Plusieurs cuves par niveau.
- Emplacements du corps : **tête, bras, jambes, dos**.
- Le **même élément a un effet différent selon l'emplacement**.
- Le corps conditionne tout, y compris la perception et le déplacement :
  - sans yeux : écran noir et brouillé, vision par **écholocalisation** ;
  - sans jambes : le glob **roule** ;
  - sans gueule : il **absorbe lentement** les cadavres en restant dessus.
- **Greffe aléatoire** : dans une cuve, le joueur peut s'abandonner au hasard de la mutation. Ce
  choix est récompensé.
- **Greffes dorées** : meilleures statistiques, capacités légèrement différentes ou
  supplémentaires. Les ennemis aux reflets dorés ont plus de chances d'en donner.

### Le corps

Le Rebut greffé a **une vraie tête** : crâne, museau, cou, orbites. Sans greffe, son visage est
scellé (orbites refermées, bouche soudée). Les yeux greffés au crâne se logent dans les orbites.

Le protagoniste (nom de travail : **le Rebut**) commence en boule. Dès la première greffe, la
boule s'étire en une silhouette presque humaine : tête, torse, bras mous. Avec des jambes il se
tient debout (boîte de collision plus haute) ; sans jambes, le torse se traîne. En esquive, il se
remet en boule.

Six emplacements, un rôle fixe chacun, pour comprendre son corps sans tutoriel :

| Emplacement | Rôle | Commande |
| --- | --- | --- |
| Crâne | perception, protection | — |
| Mâchoire | attaque secondaire | Spécial (K / Y) |
| Bras | attaque principale | Attaque (J / X) — sans greffe : **se jeter** |
| Torse | passifs lourds | — |
| Jambes | locomotion | déplacement, saut |
| Dos | passifs | — |

Un emplacement ne porte qu'une greffe. Remplacer une greffe demande une confirmation explicite.

### Table éléments × emplacements

La source de vérité est `src/data/grafts.json` (24 cases, chacune avec une variante dorée). Résumé :

| | Crâne | Mâchoire | Bras | Torse | Jambes | Dos |
| --- | --- | --- | --- | --- | --- | --- |
| **Jambes** | *Couronne de pattes* : petit saut, cercle de vision | *Mandibules-pattes* : bond plongeant, petit saut | *Bras-pattes* : ruade en trois temps, agile, saut moyen | *Thorax à pattes* : très rapide, agile, saut moyen | *Jambes* : debout, marche et grand saut | *Pattes dorsales* : agile, bon saut, +1 saut aérien |
| **Gueule** | *Crâne-gueule* : dévore, les cadavres soignent plus | *Gueule* : morsure en trois temps, dévore | *Bras-gueules* : morsures à allonge qui soignent, en trois temps | *Gueule ventrale* : mord au contact | *Pieds-gueules* : mord en retombant | *Gueule dorsale* : riposte au corps à corps |
| **Yeux** | *Yeux* : vision complète, rien d'autre | *Regard* : rayon maintenu qui sidère, large cône | *Yeux-pédoncules* : tir de larme, long cône | *Torse aux cent yeux* : grand cercle, résistance psychique | *Yeux plantaires* : bande au ras du sol, voit le butin | *Yeux dorsaux* : cercle moyen, dos gardé |
| **Glande** | *Fumerolles* : éclaire loin, sent les ennemis dans le noir | *Souffle* : feu maintenu, enflamme, puis recharge | *Poings ardents* : trois temps, la finition enflamme | *Fournaise* : ceux qui vous touchent prennent feu | *Semelles de braise* : l'esquive laisse une traînée de feu | *Tuyère* : maintenir le saut pour planer |
| **Carapace** | *Casque* : protection physique et psychique | *Bec* : coups très rapides, en trois temps | *Masses* : coups lents et lourds, en trois temps | *Plastron* : armure et PV, plus lent | *Sabots* : piétinement, résiste au recul | *Dos blindé* : dos gardé, l'esquive blesse |

### Greffer « au mauvais endroit » doit rester un vrai choix

Problème : si ne pas voir ou ne pas sauter est trop pénible, les yeux iront toujours au crâne et
les jambes toujours aux jambes, et la table ne sert à rien. Règle retenue :

- **Des yeux, où qu'ils soient, donnent une vue utilisable** (cercle, cône ou bande, de taille
  généreuse) **plus un bonus propre à l'emplacement**. Le crâne donne la vue complète et rien
  d'autre : c'est le choix confortable, pas le choix fort.
- **Des jambes, où qu'elles soient, donnent un moyen de se déplacer** : au minimum un saut, souvent
  le drapeau `agile` (arrêts et demi-tours nets, comme en marchant). L'emplacement Jambes donne le
  meilleur saut et la station debout, sans rien d'autre.
- L'emplacement « naturel » est donc le plus propre, jamais le plus puissant.

Un test vérifie ces deux garanties pour les six emplacements.

### Stature

Chaque greffe compte pour la stature du corps : saine 1, vigoureuse 2, nécrosée 0, +1 si dorée.
La stature ajoute des PV et des dégâts, agrandit le corps à l'écran et allonge sa boîte de
collision debout (`tuning.stature.*`). Un corps de belles greffes devient visiblement plus grand
et plus fort ; un corps de greffes pourries reste chétif.

### Feu et brûlure (monde 1, étape 2)

- **Brûlure** : un nombre d'images pendant lesquelles la cible perd des PV à intervalle fixe, sans
  recul ni étourdissement. Une brûlure plus longue remplace la plus courte, elles ne se cumulent
  pas. Le joueur brûle aussi ; **une esquive étouffe les flammes** (`tuning.burn.*`).
- **Sol en feu** (`hazards`) : flaques de bile des Bouilleurs, traînée des Semelles de braise. Le
  feu n'embrase que le camp adverse de celui qui l'a posé. Traverser en esquive ne brûle pas.
- Une attaque enflamme si elle porte `burn` (données). Le feu est vert : c'est de la bile, et l'or
  reste réservé à la grâce.
- Le feu éclaire, et se sent même sans yeux.

### Issue d'une greffe

Une greffe peut ne pas prendre comme prévu. L'issue est tirée dans la cuve, au moment de la
greffe (choisie ou aléatoire), selon les poids de `grafts.json` § `outcomes` :

| Issue | Effet | Poids |
| --- | --- | --- |
| saine | la greffe prend | 50 |
| nécrosée | efficacité × 0,65 (dégâts, saut, portée de vision…) | 17 |
| vigoureuse | efficacité × 1,3 | 11 |
| dégénérée | tissu imprévu : un compromis tiré dans `mutations` (ex. +25 % de dégâts, −12 % de vitesse) | 16 |
| rejetée | l'élément est perdu, le corps ne change pas | 6 |

- Des yeux nécrosés sur la tête ne donnent plus la vision complète, mais un cercle
  (`impairedSightRadius`).
- Les organes de la première créature sont « stables » : ils prennent toujours (sinon un rejet
  des jambes bloquerait la salle).
- L'issue se voit sur le corps : chairs noircies, greffe plus grosse, excroissances.
- La cuve montre la greffe en gros plan (organe descendu, suture, verdict).

### Primitives d'effet

Le code ne connaît pas les greffes, seulement ces primitives (`src/sim/grafts.ts`) :

- `stat` : modifie une statistique du corps (`add`, `mul`, `max`).
  Stats : `jumpPower`, `airJumps`, `moveSpeedMult`, `armor`, `psychicResist`, `rearGuard`,
  `thorns`, `contactDamage`, `knockbackResist`, `stompDamage`, `dodgeDamage`, `maxHpBonus`,
  `damageMult`, `damageTakenMult`, `eatHeal`.
- `flag` : `walk` (marche au lieu de rouler), `devour` (mange vite), `seeLoot`.
- `vision` : `full`, `radius`, `cone`, `band`. Sans aucune source : écholocalisation seule.
- `attack` : associe une attaque de `attacks.json` au bouton `attack` ou `special`.

### Butin

Tirage à la mort de l'ennemi (pour que `seeLoot` puisse le montrer), obtenu quand le cadavre est
mangé. Constantes dans `tuning.json` § `drops` :

0. la première créature donne **yeux, jambes et gueule** : le noir n'est qu'un prologue. (Option
   désactivée par défaut : `drops.firstKillGivesRoomDrop` fait donner des yeux au premier
   combattant tué.)
1. l'ennemi a une liste `guaranteed` (la première créature) → tous ces éléments, non dorés ;
2. sinon : chance `baseChance` (`goldenEnemyChance` si l'ennemi est doré) d'obtenir **un** élément ;
3. l'élément est choisi selon les poids `dropTable` de l'ennemi (`enemies.json`) ;
4. il est doré avec la probabilité `goldenGraftChance` (`goldenGraftChanceFromGolden` si l'ennemi
   est doré).

### Cuve

- Interagir près d'une cuve ouvre le menu ; la simulation est en pause.
- Greffe choisie : un élément de l'inventaire dans un emplacement.
- **Mutation aléatoire** : un élément de l'inventaire au hasard dans un emplacement au hasard.
  Récompense : `vat.randomRewardIchor` d'ichor et `vat.randomRewardHeal` PV.
- L'élément remplacé est **perdu** par défaut (`vat.replacedGraftReturns`).

## 3. Structure d'une run (vision, non implémentée)

- 4 ou 5 niveaux, un biome par niveau, puis le Roi.
- Dans un niveau : explorer, farmer des greffes, affronter le boss quand on veut.
- Une **horloge par niveau** limite le farm. Proposition par défaut, **à valider** : à
  l'expiration, le boss vient chercher le joueur.
- Si le joueur tue le Roi, il le mange et devient Roi. À la run suivante, le Roi est le glob de la
  run précédente : mêmes greffes, plus gros, plus fort, plus sombre.

### Niveau : salles et passages (implémenté, monde 1 étape 1)

- Les salles sont dessinées à la main dans `src/data/level.json` (`rooms`). Le `plan` dit comment
  la graine les enchaîne : la Fosse, puis `combatCount` salles de combat tirées dans `combat`, avec
  la salle des cuves glissée parmi elles, jamais juste après la Fosse.
- Chaque salle déclare ses passages (`entry`, `exit`, `branch`). On les franchit avec la touche
  d'interaction. Une salle quittée garde ses ennemis et ses cadavres tels quels.
- La porte du boss est une branche de la première salle après la Fosse. Elle est scellée tant que
  le boss n'existe pas (`plan.bossSealed`).
- **La Niche dorée** : détour facultatif accroché à une salle de combat (jamais celle de la porte du
  boss). Elle contient un ennemi doré : plus dangereux, bien plus généreux en greffes dorées.
- Une entrée d'ennemi peut porter `count` : elle fait alors apparaître une meute.
- **Horloge : le repas du Roi** (`tuning.clock.*`, `level.json` : `plan.tolls`, `plan.huntWave`).
  La cloche sonne à intervalle fixe ; chaque coup fait tomber des restes (des ennemis, donc du
  butin) dans la salle où se trouve le joueur. Après le dernier coup, les restes ne cessent plus
  de tomber si le niveau n'a pas de boss libre ; sinon c'est le boss qui vient (ci-dessous).
  L'horloge démarre quand on quitte la Fosse et s'arrête pendant le menu de cuve.
- **Boss : la Trieuse** (`enemies.json` : `trieuse` et `trieuse_*`, `level.json` : `plan.boss`).
  Un corps et trois membres tranchables, chacun avec ses PV et son attaque : bras-masse (frappe
  au sol), grappe d'yeux (rayon au ras du sol, à sauter), gueule ventrale (morsure de près).
  Un membre tranché tombe en cadavre à butin garanti ; un des trois est doré, tiré par la graine.
  Tant qu'il reste un membre, le corps est protégé (`armorWithLimbs`). Avec moins de
  `soloBelowLimbs` membres, elle lance des carcasses et charge, et attaque plus souvent.
  Elle attend dans la Table de tri, sous la première salle de combat. Au dernier coup de cloche
  elle tombe dans la salle du joueur, puis le suit (`tuning.clock.bossFollowSeconds`).
  La tuer puis la manger soigne (`eatHeal`) et termine le niveau (`world.cleared`).
- Mourir relance une run : nouvelle graine, nouveau tirage, corps nu.

## 4. Combat et sensations

Attendus du brief, et où ils vivent :

| Attendu | Implémentation | Réglages (`tuning.json`) |
| --- | --- | --- |
| 60 images/s à pas fixe | `src/game/loop.ts`, accumulateur | — |
| Saut à hauteur variable | relâcher coupe la vitesse verticale | `jump.cutMult` |
| Coyote time | saut toléré après avoir quitté le sol | `jump.coyoteFrames` |
| Tampon d'entrées | saut, attaque, spécial, esquive | `input.bufferFrames` |
| Hitstop | gel global de la simulation à l'impact | `hitstop` de chaque attaque, `combat.hitstopMult` |
| Recul | vecteur par attaque | `knockback` de chaque attaque |
| Esquive avec invulnérabilité | état `dodge` | `dodge.*` |
| Fenêtres d'annulation | `cancelFrom` par attaque : à partir de cette image, esquive, saut ou attaque en tampon annulent la récupération | `attacks.json` |
| Manette et clavier | `src/game/input.ts` | — |
| Combo en trois temps | les attaques physiques s'enchaînent si le même bouton est repressé à temps ; le troisième coup est une finition (`combo` dans `attacks.json`) | `combat.comboWindowFrames` |
| Attaque maintenue | active tant que le bouton est tenu, touche à chaque tic, puis recharge en proportion du temps tenu (`channel` dans `attacks.json`) | `maxFrames`, `tickFrames`, `cooldownPerFrame` |

Principe de design des attaques : **physique = peu de temps mort, récompensé par le combo** ;
**souffle, rayon, crachat = puissant mais maintenu, puis temps de recharge**. Le Regard est le
premier exemple d'attaque maintenue ; une gueule qui crache du feu suivra ce modèle.

Une attaque (`attacks.json`) se lit comme dans un jeu de combat : `startup` (préparation),
`active` (la hitbox existe), `recovery` (récupération), en images à 60/s.

## 5. Technique

### Choix du moteur : TypeScript + simulation pure + Canvas 2D

Le brief proposait Godot 4 et laissait le choix ouvert. Décision : **TypeScript, sans moteur**.

Raisons :

- **Lucas lit et modifie le code.** C'est son langage ; typecheck, lint et tests sont ses outils.
- **La cible immédiate est le navigateur.** Le build pèse quelques dizaines de Ko et se charge
  instantanément (un export web Godot pèse plusieurs dizaines de Mo).
- **La logique séparée du rendu est la forme naturelle** : `src/sim` est une bibliothèque pure,
  testée en headless par Vitest en moins d'une seconde, sans binaire de moteur dans la CI.
- **Le déterminisme est gratuit** (pas fixe + graine), ce qui servira au Roi hérité et aux replays.
- **Tout est vérifiable automatiquement** : le jeu est piloté dans un vrai navigateur pendant le
  développement.

Ce qu'on perd, honnêtement :

- **Pas d'éditeur** (scènes, animation, tuiles). Compensé par des fichiers de données et, plus
  tard, des outils standards (Aseprite, Tiled/LDtk) qui exportent du JSON.
- **Steam n'est pas un export natif** : il faudra emballer le jeu (Electron ou Tauri) et brancher
  Steamworks via une bibliothèque tierce. C'est une voie éprouvée par des jeux commerciaux, mais
  c'est un travail à prévoir, et les consoles seraient un portage.
- **Canvas 2D suffit pour des formes et des sprites basse résolution**, pas pour un éclairage ou
  des shaders ambitieux. Le rendu est isolé dans `src/game/render` : le remplacer par un rendu
  WebGL (PixiJS par exemple) ne touche pas la simulation.

Si Lucas préfère Godot après avoir joué, la simulation se porte : les données JSON et les règles
restent, seul le code est à réécrire. Le plus tôt est le mieux.

### Principes

- Résolution interne **320 × 180**, mise à l'échelle entière sans lissage. L'interface est dessinée
  par-dessus dans un espace virtuel de 480 × 270.
- Unités : pixels, secondes pour les vitesses, **images** pour les durées de combat.
- `GameConfig` = `tuning` + `attacks` + `enemies` + `grafts` + `room` : la ressource unique de
  configuration, découpée en cinq fichiers JSON par domaine, entièrement modifiable en direct.
- Aléatoire : `mulberry32` à graine, état dans le monde. Graine par l'URL : `?seed=123`.
- Le monde publie une liste d'événements par pas (`hit`, `death`, `eat`, `pulse`…) : le rendu en
  tire particules, tremblement d'écran et ondes d'écholocalisation.

### Debug

- **F1** : overlay (hitboxes, état du personnage, images/s, graine).
- **F2** : panneau de réglage en direct de toute la configuration, sauvegardé dans le navigateur,
  exportable en JSON ; boutons pour donner des éléments, relancer la salle, forcer la vision.
- **P** : pause, **O** : avancer d'une image.

## 6. Images

Style visé : pixel art sombre, dense, baroque, basse résolution, palette restreinte, **or réservé
à la grâce dorée**. Références d'ambiance : Plastiboo (Vermis, Godhusk), Blasphemous. On n'en
copie aucun élément.

État actuel (`src/game`), entièrement dessiné par le code, sans fichier image :

- `palette.ts` : 25 couleurs. La scène est dessinée en formes douces et dégradés, puis chaque
  pixel est ramené à la palette avec un tramage ordonné : c'est ce qui donne le grain sale.
- **L'or n'est pas dans la palette** : il est posé sur un calque à part, après le tramage et
  l'obscurité. Il ne s'assombrit donc jamais.
- `backdrop.ts` : mur du fond et sol générés une fois (maçonnerie, arches, coulures, chair
  pendante, chaînes).
- `sprites.ts` : le glob et un dessin par case de la table (16 greffes, grandes, animées par
  l'attaque), les ennemis, les cadavres, la cuve. Les issues de greffe changent le dessin.
- `render.ts` : obscurité percée par la lumière du glob et des cuves, brume, vignette.
  Réglages dans `tuning.json` § `look`.

Limites et suite : `docs/ART_PIPELINE.md`.

## 7. Livraison 1 : une salle

Sans menu, sans histoire, sans génération de niveau.

1. Le glob roule et peut se jeter sur un ennemi.
2. Un ennemi tombe du ciel et meurt ; le glob le mange et obtient jambes et gueule.
3. Une cuve permet de greffer, avec l'option aléatoire.
4. Avec des jambes : marche et saut. Avec une gueule : morsure.
5. Deux autres ennemis, dont un aux reflets dorés ; taux de drop réels.
6. Yeux et carapace en drop, avec leurs effets (les six emplacements sont implémentés).

Ennemis : la **charogne céleste** (tombe et meurt), le **rampant** (humanoïde difforme aux bras
trop longs, corps à corps, doré dans la salle) et la **corolle** (fleur de chair flottante
couverte d'yeux, tire un orbe psychique ; identifiant `crieur`).

## 8. Valeurs par défaut choisies faute de règle

Toutes en configuration, toutes à valider :

| Sujet | Défaut | Clé |
| --- | --- | --- |
| Élément remplacé dans une cuve | perdu | `tuning.vat.replacedGraftReturns` |
| Récompense de la mutation aléatoire | 15 ichor + 20 PV | `tuning.vat.randomReward*` |
| Monnaie | « ichor », sans usage pour l'instant | — |
| Usages d'une cuve | illimités | — |
| Manger | automatique en restant sur le cadavre (tolérance `reach`) ; soigne un peu | `tuning.eat.*` |
| Ennemis de la salle | une nouvelle vague tombe du ciel après la mort des deux | `tuning.room.respawnSeconds` (0 = jamais) |
| Mort du joueur | la salle recommence, corps et inventaire perdus | — |
| Esquive | disponible dès le départ, même en boule | `tuning.dodge.*` |
| Ennemi doré | PV, dégâts et vitesse multipliés | `tuning.golden.*` |
| Cinématique d'ouverture | jouée une fois au lancement, pas après une mort ; passable | `tuning.intro.enabled`, `?nointro` |
| Croissance du corps | stature = somme des greffes saines, vigoureuses, dorées | `tuning.stature.*` |
| Passages pendant un combat | ouverts : on peut fuir | `tuning.level.doorsLockedInCombat` |
| Vagues qui retombent | seulement dans la Fosse, en attendant l'horloge | `respawns` de chaque salle |
| Esquive et feu | l'esquive éteint la brûlure du joueur | `tuning.burn.dodgeExtinguishes` |
| Glande aux jambes | ne donne ni marche ni saut : on roule en laissant du feu | `grafts.json` |
| Ennemi doré de la Fosse | retiré : le doré se mérite dans la Niche | `level.json` |
| Coque du Porte-coque | absorbe 85 % des dégâts de face ; dos, dessus et feu passent en entier | `enemies.json` : `frontArmor`, `turnFrames` |
| Butin de la Vermine | 12 % au lieu de 45 % | `enemies.json` : `dropChance` |
| Vagues de la Fosse | supprimées : l'horloge fournit les renforts | `respawns` de la salle |
| Corps de la Trieuse | n'encaisse que 40 % des dégâts tant qu'il lui reste un membre | `enemies.json` : `armorWithLimbs` |
| Membres restants à sa mort | perdus, sans butin : il faut trancher avant de tuer | `sim/boss.ts` |
| Membre doré de la Trieuse | un sur trois, tiré par la graine | `sim/boss.ts` |
| Porte de la Table de tri | ouverte dès le début | `level.json` : `plan.bossSealed` |
| Fin du monde 1 | bandeau de fin, R relance ; le monde 2 n'existe pas | `ui.ts` |
| Départ de l'horloge | en quittant la Fosse, pas avant | `tuning.clock.startsOnLeavingStart` |
| Écholocalisation | onde périodique émise par le glob ; les chocs en émettent aussi | `tuning.echo.*` |

## 9. Questions ouvertes

Voir le compte rendu de livraison ; les décisions prises sont reportées ici.

Ouvertes après la livraison « combos, stature, cinématique » :

- Texte de la cinématique : la phrase sur le Roi (« Là-haut, le Roi, touché par la grâce dorée,
  mange et jette ses restes. ») et l'idée que la fosse est son puits à restes sont des
  propositions, à valider.
- Barème de stature (1 / 2 / 0, +1 doré) et plafonds : valeurs par défaut, à régler en jouant.
- Faut-il un corps greffé sans yeux moins aveugle (vue trouble de base) ? Non implémenté : toute
  greffe d'yeux donne déjà une vue utilisable.
- Monde 1 : biome, ennemis, boss, nouveaux éléments, horloge. Proposition à écrire avant de coder.

Ouvertes après la livraison « la Trieuse » :

- Équilibrage du boss (PV, dégâts, cadence, 40 % d'armure) : jamais joué par un humain.
- Faut-il sceller sa porte jusqu'à la cloche, ou garder le défi anticipé ?
- Les membres non tranchés sont perdus à sa mort : assez lisible pour le joueur ?
- Que se passe-t-il après le Charnier (transition vers le monde 2) ?
