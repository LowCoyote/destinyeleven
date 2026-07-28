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

### Chasse au défi « Premier de cordée »

Un bouton dans le popup pour le défi le plus ingrat du jeu : **être convoqué en sélection A avant 19 ans**. Il faut, à 17 ou 18 ans, être simultanément à ~78-81 d’OVR *et* ~53-58 de réputation — un gamin de 18 ans plafonne en moyenne à 55 d’OVR.

Deux choses qu’on ne peut pas devenir sans lire le moteur :

- **Le piège.** L’événement « le sélectionneur appelle » se déclenche dès 66 d’OVR / 35 de réputation. Accepter rend `natTeam.active` vrai — or le seul endroit qui accorde le défi exige l’inverse. Répondre présent **condamne définitivement** le défi pour cette carrière. La chasse décline systématiquement.
- **La nationalité doit être moyenne.** La chance d’être un « prodige » (indispensable ici) est multipliée par le poids de la nationalité, alors que la remise sur les seuils de convocation augmente quand ce poids baisse. L’optimum est au milieu : Colombie, Suisse, Mexique, Turquie, Belgique. Jouer français, c’est 1 réussite sur 20 000.

Le bouton applique le profil optimal (**Colombie · Attaquant · Fils de sportif pro · Hygiène de pro · Agent ambitieux**), passe en Turbo avec relance auto, et **abandonne la carrière dès 19 ans** sans convocation — elle ne peut plus rien donner. L’autopilote s’arrête tout seul dès le défi débloqué.

> Il faut équiper les perks **Déjà repéré** (200 🪙) et **Don précoce** (400 🪙) : sans eux le taux est divisé par 32. Le popup prévient s’ils manquent.

Chiffres mesurés en simulant le vrai moteur (v9.9) sur ~1,8 M de carrières : **~1 réussite toutes les 150 carrières** avec le profil complet, et **8× moins de clics par réussite** grâce à l’abandon précoce (487 saisons jouées par badge, contre 4 002 en bouclant des carrières entières) — soit de l’ordre de 10 min en Turbo. Le badge n’est décerné qu’au terme d’une carrière menée à la retraite : une fois la convocation obtenue à 18 ans, la carrière est jouée jusqu’au bout.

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
