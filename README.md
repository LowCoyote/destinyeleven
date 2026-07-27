# Coach Destiny Eleven

Extension Chrome pour [Destiny Eleven](https://www.destinyeleven.com/) : un petit coach qui te murmure *« prends celui-là »* pour viser une **carrière de légende**.

## Disclaimer (section nullos)

Tricher à Destiny Eleven, c’est un peu comme regarder le résumé avant le match. Techniquement tu « gagnes », mais tu te prives du meilleur : le genou pété à 19 ans, le Ballon d’Or qui passe sous le nez, le mercato pourri, et le « Carrière discrète » bien mérité.

Le jeu est conçu pour que chaque choix compte. Spoiler la réponse, c’est trahir un peu l’esprit. On est d’accord.

…Sauf que tu es déjà ici. Donc soit t'es curieux, soit tu as ragequit trois fois d’affilée sur une panenka. Dans les deux cas : l’extension est là. Utilise-la, assume, et ne va pas te vanter d’être une légende du football mondial sur Twitter ensuite. On sait.

> Non affiliée au jeu. Pas une triche « auto-win » non plus : le RNG peut encore t'humilier.  
> Si Maxence (ou qui que ce soit derrière D11) lit ça : désolé !

## Installation

1. Chrome → `chrome://extensions`
2. Activer **Mode développeur**
3. **Charger l’extension non empaquetée**
4. Sélectionner ce dossier (celui avec `manifest.json`)
5. Recharger [destinyeleven.com](https://www.destinyeleven.com/)

> **Après chaque rechargement de l’extension, rechargez aussi la page du jeu.** Chrome laisse tourner l’ancien script de contenu, qui devient orphelin (`Extension context invalidated`). L’extension le détecte : elle coupe l’autopilote — qui ne serait plus pilotable depuis le popup — et la pastille affiche **AUTO · RECHARGER LA PAGE** (cliquable pour recharger).

## Utilisation

- En carrière : pastille **Coach D11 · ON** en haut à droite
- Le choix recommandé a le badge **MEILLEUR** + un score `EV`
- Tu peux couper via la pastille ou le popup

### Autopilote (optionnel, désactivé par défaut)

Depuis le popup :

- **Autopilote** : l’extension clique elle-même le meilleur choix (événements, moments clés, mercato, « Continuer »)
- **Préférences de carrière** : nationalité, poste, origine, adolescence, entourage — appliquées automatiquement à chaque nouvelle carrière, modifiables à tout moment. L’étape académie prend la meilleure offre.
- **Relance auto** : enchaîne les carrières en boucle
- **Continuer en arrière-plan** : l’autopilote ne se met plus en pause quand l’onglet est caché. Attention : Chrome bride les onglets cachés (≈1 action/min après 5 min) — pour la pleine vitesse, garder la fenêtre du jeu visible (même minuscule, ou sur un coin d’écran), ou lancer Chrome sans bridage : `open -a "Google Chrome" --args --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`
- **Arrêt sur objectif** : quand l’OVR dépasse le seuil (défaut 90), la carrière est jouée jusqu’à la retraite puis l’autopilote **s’arrête sur la fiche finale** au lieu de relancer. Sans effet si la relance auto est décochée. Repère : OVR ≥ 90 ≈ 3–4 % des carrières, ≥ 85 ≈ 15 % — donc ~8 min de farming en Turbo pour un 90+.
- **Vitesse** : lent / normal / **Turbo**. En Turbo, l’extension plafonne les temporisations du jeu (420 et 720 ms → ~10 ms) **pendant ses propres clics uniquement** : vos clics manuels gardent la vitesse normale. Environ 20 actions/s, une carrière en ~20 s au lieu de ~5 min.

En jeu, la pastille **AUTO** sert de coupe-circuit. L’autopilote ne confirme jamais une boîte de dialogue (elles effacent la carrière) et se met en pause sur les écrans boutique/badges/etc. Les outcomes restent aléatoires : on maximise l’espérance, pas le script divin.

## Structure

```text
manifest.json
content/     injection + scorer
popup/       on/off
icons/
```

## Ce qu’elle couvre

| Écran | Comportement |
|-------|----------------|
| Événements | Espérance carrière (`careerEV`) |
| Mercato / prêts | Niveau club, âge, salaire |
| Moments clés | Probabilité de succès estimée |
| Fin de carrière | Continuer vs raccrocher |
