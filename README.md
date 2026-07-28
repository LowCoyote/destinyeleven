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

### Chasse aux défis

Deux boutons dans le popup, pour les deux défis les plus ingrats du jeu. Chacun applique un profil de carrière optimal, passe en Turbo avec relance auto, dévie les recommandations vers le défi visé, et **s'arrête tout seul dès qu'il est débloqué**. Les deux exigent les perks **Déjà repéré** (200 🪙) et **Don précoce** (400 🪙) équipés — le popup prévient s'ils manquent.

Tous les chiffres ci-dessous sont mesurés en simulant le vrai moteur du jeu (v9.9), pas estimés.

#### 🐤 Premier de cordée — *être convoqué en sélection A avant 19 ans*

Il faut, à 17 ou 18 ans, être simultanément à ~78-81 d'OVR *et* ~53-58 de réputation — un gamin de 18 ans plafonne en moyenne à 55 d'OVR. Deux choses qu'on ne peut pas deviner sans lire le moteur :

- **Le piège.** L'événement « le sélectionneur appelle » se déclenche dès 66 d'OVR / 35 de réputation. Accepter rend `natTeam.active` vrai — or le seul endroit qui accorde le défi exige l'inverse. Répondre présent **condamne définitivement** le défi pour cette carrière. La chasse décline systématiquement.
- **La nationalité doit être moyenne.** La chance d'être un « prodige » (indispensable ici) est multipliée par le poids de la nationalité, alors que la remise sur les seuils de convocation augmente quand ce poids baisse. L'optimum est au milieu : Colombie, Suisse, Mexique, Turquie, Belgique. Jouer français, c'est 1 réussite sur 20 000.

Profil : **Colombie · Attaquant · Fils de sportif pro · Hygiène de pro · Agent ambitieux**. Passé 19 ans sans convocation la carrière ne peut plus rien donner : la chasse **l'abandonne** (487 saisons jouées par badge, contre 4 002 en bouclant des carrières entières — 8× moins de clics). **~1 réussite / 150 carrières**, de l'ordre de 10 min en Turbo.

#### 🎯 Triplé mythique — *championnat + Coupe des Champions + Coupe du Monde la même saison*

La Coupe du Monde n'a lieu que les années ≡ 2 (mod 4), donc aux âges 16, 20, 24, 28, 32, 36 et 40. Le levier dominant est contre-intuitif :

- **Ne pas raccrocher à 34 ans.** 94 % de la probabilité se joue à partir de 28 ans, dont 47 % aux seuls Mondiaux de 36 et 40 ans. La chasse **refuse la retraite jusqu'à 40 ans** puis raccroche (les saisons 41-42 ne contiennent aucun Mondial). Ce seul réglage vaut **×1,9**, plus que tous les autres réunis.
- **Ici la nationalité doit être forte** : le poids CDM intervient *au carré* dans le tirage du Mondial. France, Brésil et Argentine (1,0) écrasent tout le reste — les Pays-Bas sont déjà à 0,45.
- **Aucun abandon précoce.** Mesuré et écarté : toutes les règles testées (« pas en club d'élite à 24 ans », « OVR < 85 à 26 ans »…) dégradent l'efficacité. Les carrières mal parties finissent par rapporter, on les joue donc en entier.

Profil : **France · Défenseur · Quartier populaire · Hygiène de pro · Agent ambitieux**. La chasse évite aussi les clubs d'élite portugais et néerlandais, dont la chance de Coupe des Champions est divisée par ~3, et privilégie le trait *Sang froid* (il pèse deux fois sur un titre mondial). **~1 réussite / 250 carrières** (validé par comptage direct : 100 succès sur 25 000 carrières), soit de l'ordre de **1 h 20 en Turbo** — lancez et laissez tourner. À titre de comparaison, le profil par défaut sans perk tourne à 1 / 1 087.

> Le badge n'est décerné qu'au terme d'une carrière menée à la retraite, et jamais si elle s'arrête sur blessure : une fois le défi acquis, la carrière est jouée jusqu'au bout.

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
