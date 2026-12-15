# Eat the King

Roguelite d'action-plateforme 2D, sombre et organique. Le joueur est un glob qui mange ses
ennemis, greffe leurs organes dans des cuves, et doit tuer puis manger le Roi.
Le design complet est dans `docs/DESIGN.md`. Lis-le avant toute modification de gameplay.

Auteur et décideur : Lucas (développeur backend TypeScript).

## Langues

- Documentation et textes du jeu : **français**.
- Code, identifiants, noms de fichiers, commits : **anglais**.

## Pile technique

TypeScript strict, Vite, Canvas 2D, Vitest, ESLint. Pas de moteur : voir la justification dans
`docs/DESIGN.md` § Technique.

## Commandes

```bash
npm install        # dépendances
npm run dev        # serveur de dev, http://localhost:5173
npm test           # tests de la simulation (headless, Vitest)
npm run typecheck  # tsc --noEmit
npm run lint       # ESLint
npm run build      # build statique dans dist/
npm run check      # lint + typecheck + tests + build : doit être vert avant de rendre
```

## Architecture

```
src/data/   JSON : tuning, attacks, enemies, grafts, level (salles et plan du niveau). Tout réglage vit ici.
src/sim/    Simulation pure et déterministe. AUCUN accès DOM, canvas, horloge ou Math.random.
src/game/   Navigateur : boucle à pas fixe, entrées, rendu pixelisé (palette, sprites, décor),
            HUD, menu de cuve, cinématique d'ouverture, debug.
tests/      Tests Vitest de src/sim.
docs/       DESIGN.md (référence), WORLD_1.md (monde 1, étapes), IDEAS.md (idées hors périmètre),
            ART_PIPELINE.md.
```

Règles d'architecture, non négociables :

1. **La simulation ne dépend pas du rendu.** `src/sim` n'importe jamais `src/game`. Le rendu lit
   l'état du monde et la liste `world.events` ; il n'écrit jamais dans le monde.
2. **Pas fixe à 60 Hz.** `stepWorld(world, input)` avance d'exactement 1/60 s. Les durées de combat
   sont en images (frames), les vitesses en px/s.
3. **Aléatoire à graine uniquement.** Tout tirage passe par `world.rng` (`src/sim/rng.ts`).
   `Math.random` est interdit dans `src/sim` (règle ESLint).
4. **Aucun nombre magique de réglage dans le code.** Vitesses, gravité, dégâts, taux de drop,
   durées : dans `src/data/*.json`, lus à chaque image via `world.cfg`, donc modifiables en direct
   par le panneau de debug.
5. **La table éléments × emplacements est une donnée** (`src/data/grafts.json`). Le code ne connaît
   que des primitives d'effet (stat, flag, vision, attaque) ; brûlure et sol en feu passent par
   des stats et par le champ `burn` des attaques. Ajouter une greffe = éditer le JSON.
   Ajouter une primitive = code + test.

## Règles de travail

- Ne pas élargir le périmètre. Une idée hors périmètre va dans `docs/IDEAS.md`.
- Règle de design manquante : choisir une valeur par défaut, la mettre en configuration, la
  signaler dans le compte rendu et dans `docs/DESIGN.md` § Questions ouvertes.
- Petits commits au format conventionnel (`feat:`, `fix:`, `docs:`, `test:`, `chore:`…).
- `npm run check` vert avant de rendre.
- Ne copier aucun élément reconnaissable des jeux de référence.
- Après chaque livraison : s'arrêter, rendre un compte rendu, attendre que Lucas ait joué.

## Déploiement

`.github/workflows/ci.yml` : lint, typecheck, tests, build à chaque push ; déploiement de `dist/`
sur GitHub Pages. Pages doit être réglé sur « Source : GitHub Actions » dans les réglages du dépôt.
