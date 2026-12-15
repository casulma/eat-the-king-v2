# Monde 1 — Le Charnier

Proposition validée par Lucas. Avancement : étapes 1 (salles, passages), 2 (feu, glande, Bouilleur) et 3 (Porte-coque, Vermine,
Niche dorée), 4 (horloge) et 5 (la Trieuse) livrées. Le monde 1 est complet, jamais équilibré par un joueur.

## Idée

La cinématique pose que la fosse est le puits où le Roi jette ses restes. Le monde 1 est le fond
de ce puits : **le Charnier**. La run entière devient une remontée vers le trône, un biome par
étage. On commence au plus bas, dans ce qui pourrit.

Ambiance : boue, os, bile verte, racines qui boivent les restes. Peu de lumière, sauf ce qui
brûle. Pas d'or, sauf sur ce que la grâce a touché.

## Structure du niveau

- **Salles dessinées à la main, assemblées par la graine.** Chaque salle est un fichier de données
  comme `room.json` aujourd'hui. Pas de terrain généré : on garde la main sur le combat.
- Une run tire 7 à 9 salles : la fosse de départ (la salle actuelle), 3 ou 4 salles de combat,
  1 salle de cuve, 1 salle dorée facultative (ennemi doré, plus dangereux), la salle du boss.
- La porte du boss est atteignable tôt : on l'affronte quand on veut, comme prévu.
- Les sorties montent : on quitte chaque salle par le haut.

## Horloge : le repas du Roi

Proposition : le Roi mange à heures fixes. Une cloche sonne toutes les 90 secondes et de
nouveaux restes tombent (renforts, donc butin). Au quatrième coup (6 minutes), le boss quitte
sa salle et vient chercher le joueur, où qu'il soit. Farmer plus longtemps = boss dans une salle
qu'on n'a pas choisie. Toutes les durées sont en configuration.

## Ennemis

| Ennemi | Comportement | Ce qu'il apprend au joueur | Butin |
| --- | --- | --- | --- |
| Rampant (existant) | mêlée, charge | le rythme de base | jambes, gueule |
| Corolle (existante) | flotte, tire un orbe psychique | lever la tête, esquiver | yeux |
| **Bouilleur** | sac gonflé qui crache de la bile brûlante en cloche ; éclate à sa mort | ne pas rester au sol au même endroit | **glande** |
| **Porte-coque** | lent, blindé de face ; vulnérable de dos et par-dessus | contourner, piétiner, esquiver à travers | carapace |
| **Vermine** | nuée de petites pattes, très peu de PV, arrive par cinq ou six | les combos et les attaques maintenues | jambes (rare) |

## Nouvel élément : la glande

Une poche de bile inflammable. Elle introduit le feu et l'état **brûlure** (dégâts dans le temps).

| Crâne | Mâchoire | Bras | Torse | Jambes | Dos |
| --- | --- | --- | --- | --- | --- |
| *Fumerolles* : éclaire loin, révèle les ennemis dans le noir | *Souffle* : crache du feu tant qu'on maintient, puis recharge | *Poings ardents* : combo en trois temps, la finition enflamme | *Fournaise* : brûle ceux qui vous touchent | *Semelles de braise* : l'esquive laisse une traînée de feu | *Tuyère* : maintenir le saut en l'air pour planer |

Coût technique : une primitive `brûlure` et une primitive `traînée`, plus le plané. Le reste
existe déjà (attaque maintenue, combo, contact).

Second élément possible, que je déconseille pour ce monde afin de tenir le périmètre : le
**tendon** (fouets à longue allonge, langue qui attire l'ennemi, bond chargé).

## Boss : la Trieuse

Au fond du puits, une créature énorme trie les restes du Roi et garde les meilleurs morceaux pour
elle. Son corps est fait de greffes, comme le vôtre.

- **Ses membres sont des greffes qu'on peut trancher.** Un bras-masse, une grappe d'yeux, une
  gueule ventrale. Chaque membre a ses PV et son attaque.
- **Ce qu'on tranche tombe comme butin garanti.** L'ordre dans lequel on la démonte est donc un
  choix de build, pas seulement de tactique. Un de ses membres est doré.
- Trois temps : elle frappe au sol (masse), balaie la salle du regard (rayon à sauter), puis,
  amputée, lance des carcasses et charge.
- Morte, on la mange : gros soin, et la sortie vers le monde 2 s'ouvre.

## Ordre de construction proposé

Chaque étape est une livraison jouable, avec arrêt pour que tu joues.

1. Plusieurs salles, portes, assemblage par graine, mort = retour à la fosse. **Livré.** Écarts :
   toutes les sorties sont au niveau du sol (un corps sans vrai saut ne doit pas rester bloqué),
   et la salle dorée arrive à l'étape 3.
2. Brûlure, glande (six cases), Bouilleur. **Livré.** Ajouts non prévus : l'esquive éteint les
   flammes du joueur ; le feu est vert (bile), pour ne pas toucher à l'or.
3. Porte-coque et Vermine, salle dorée. **Livré.** Le Rampant doré de la Fosse est redevenu
   ordinaire : le doré ne se trouve plus que dans la Niche.
4. Horloge et cloche. **Livré.** En attendant la Trieuse, le dernier coup fait pleuvoir les
   restes sans fin au lieu d'amener le boss. L'horloge ne démarre qu'en quittant la Fosse.
5. La Trieuse. **Livré.** Écarts et choix par défaut : la porte de la Table de tri n'est pas
   scellée (`plan.bossSealed`), on peut aller la défier avant la cloche ; au dernier coup, c'est
   elle qui tombe dans la salle du joueur puis le suit de salle en salle, blessures conservées ;
   tant qu'il lui reste un membre, son corps n'encaisse que 40 % des dégâts ; les membres encore
   attachés à sa mort sont perdus (pas de butin) ; le membre doré est tiré par la graine ;
   le monde 2 n'existe pas : la manger affiche la fin du Charnier.

## Décisions à prendre

1. Le cadre : fond du puits et remontée vers le trône, oui ou non ?
2. L'horloge en cloches, avec le boss qui vient au quatrième coup ?
3. La Trieuse et ses membres à trancher comme butin ?
4. Un seul nouvel élément (glande) pour ce monde, ou aussi le tendon ?
5. Mort dans le monde 1 : on repart de la fosse avec un corps nu (roguelite strict) ?
