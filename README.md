# Eat the King

Roguelite d'action-plateforme 2D. Vous êtes un glob. Mangez, greffez, tuez le Roi, mangez le Roi.

État : **livraison 1, une salle** (formes simples, pas encore de pixel art).

## Jouer

Dans le navigateur, sans rien installer : la CI publie chaque push sur GitHub Pages
(`https://casulma.github.io/eat-the-king-v2/`, une fois Pages activé : Settings → Pages →
Source : « GitHub Actions »).

En local (Node 22) :

```bash
npm install
```

```bash
npm run dev
```

Puis ouvrir http://localhost:5173.

## Commandes

| Action | Clavier | Manette |
| --- | --- | --- |
| Bouger | ← → (ou A/D, soit Q/D en AZERTY) | stick gauche / croix |
| Sauter (avec des jambes) | Espace | A |
| Attaque (bras ; sans greffe : se jeter) | J | X |
| Spécial (mâchoire) | K | Y |
| Esquive | L ou Maj | B ou RB |
| Cuve, passage vers une autre salle | E ou ↑ | ↑ |
| Recommencer la salle | R | — |
| Overlay de debug / panneau de réglages | F1 / F2 | — |
| Pause / image suivante | P / O | — |

Paramètres d'URL : `?seed=123` fixe la graine, `?debug` ouvre l'overlay, `?nointro` saute la cinématique d'ouverture.

Sans yeux, l'écran est noir : vous percevez par écholocalisation. Pour voir la salle pendant
un test : F2 → Outils → « forcer la vision ».

## Régler le jeu

Tout est dans `src/data/*.json` et se modifie en direct avec F2. Les modifications sont gardées
dans le navigateur ; « copier mes réglages (JSON) » les exporte pour les reporter dans les fichiers.

## Développement

```bash
npm run check
```

Voir `CLAUDE.md` (règles et architecture), `docs/DESIGN.md` (design), `docs/ART_PIPELINE.md`
(images), `docs/IDEAS.md` (idées hors périmètre).
