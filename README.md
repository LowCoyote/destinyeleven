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

## Utilisation

- En carrière : pastille **Coach D11 · ON** en haut à droite
- Le choix recommandé a le badge **MEILLEUR** + un score `EV`
- Tu peux couper via la pastille ou le popup

L’extension **ne clique pas** à ta place (encore un peu de dignité). Et les outcomes restent aléatoires : on maximise l’espérance, pas le script divin.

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
