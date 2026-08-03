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

Trois boutons dans le popup, pour les trois défis les plus ingrats du jeu. Chacun applique un profil de carrière optimal, passe en Turbo avec relance auto, dévie les recommandations vers le défi visé, et **s'arrête tout seul dès qu'il est débloqué**. Tous exigent les perks **Déjà repéré** (200 🪙) et **Don précoce** (400 🪙) équipés — le popup prévient s'ils manquent.

Tous les chiffres ci-dessous sont mesurés en simulant le vrai moteur du jeu (**v10.3.1**), pas estimés.

#### 🐤 Premier de cordée — *être convoqué en sélection A avant 19 ans*

**La v10.3.1 a retourné cette chasse.** En v9.9, accepter la convocation « ordinaire » condamnait le défi et il fallait la refuser ; désormais c'est elle qui **pose le flag** dès qu'elle tombe à 18 ans ou moins. L'ancienne stratégie sabotait donc activement le défi.

- **Les seuils ont baissé** : 74 d'OVR / 36 de réputation à 18 ans, contre ~81 / ~58 en v9.9.
- **Mais une condition est apparue** : il faut être dans un club de **D1 ou d'Élite**. Les grandes nations, qui en ont le plus, l'emportent donc — l'inverse exact de l'ancienne recette qui visait une nationalité de poids moyen. France, Angleterre et Italie sont à égalité (~2,7 %) ; la Colombie est retombée à 1,3 %.
- **L'origine reste décisive** : *Fils de sportif pro* démarre à 32 de réputation, à un cheveu de la barre des 36. Les autres origines font chuter le taux d'un facteur 8 à 19.

Profil : **France · Attaquant · Fils de sportif pro · Hygiène de pro · Agent ambitieux**. Passé 19 ans sans convocation la carrière ne peut plus rien donner : la chasse **l'abandonne**. **~1 réussite / 38 carrières**, quelques minutes en Turbo.

#### 🎯 Triplé mythique — *championnat + Coupe des Champions + Coupe du Monde la même saison*

La Coupe du Monde n'a lieu que les années ≡ 2 (mod 4), donc aux âges 20, 24, 28, 32, 36 et 40 (17 ans minimum pour y participer).

- **Ne pas raccrocher à 34 ans.** La chasse **refuse la retraite jusqu'à 40 ans** puis raccroche : les saisons 41-42 ne contiennent aucun Mondial et ne peuvent donc rien apporter. Mesuré : 0,49 % contre 0,35 % en s'arrêtant à 36 ans.
- **Attaquant, plus défenseur.** En v10.3.1 l'attaquant l'emporte nettement (0,49 % contre 0,37 %) — l'inverse de la v9.9, où les postes étaient à égalité.
- **La nationalité doit être forte**, mais le poids CDM n'est plus élevé au carré : Argentine 1,00, France 0,98, Espagne 0,96, Brésil et Angleterre 0,92, puis ça chute.
- **Aucun abandon précoce.** Mesuré et écarté à nouveau : les carrières mal parties finissent par rapporter.

Profil : **France · Attaquant · Quartier populaire · Hygiène de pro · Agent ambitieux**. La chasse évite aussi les clubs portugais et néerlandais, dont la chance de Coupe des Champions est divisée par ~3, et préfère le Japon (×1,6). **~1 réussite / 204 carrières**, de l'ordre de **1 h en Turbo**.

#### 🐐 Goat — *4 Ballons d'Or et une Coupe du Monde*

Le badge suit `Engine.goatRating` : **98** avec 4 Ballons d'Or et 1 Coupe du Monde, **99** avec 5 et 2. C'est la seule façon de dépasser 97 à la fiche finale, dont la branche ordinaire est plafonnée là. Il est marqué *hors Palmarès Absolu* : il n'est pas requis pour le badge « platine ».

Le goulot n'est pas la Coupe du Monde (11 % des carrières) mais le **4ᵉ Ballon d'Or** :

- **Trois portes dures** : club en D1 ou Élite **non exotique** (l'Arabie saoudite et les États-Unis paient bien mais interdisent le Ballon d'Or), OVR ≥ 85, réputation ≥ 73.
- **Un frein anti-dynastie** : la chance est multipliée par 1,2 pour les 2ᵉ et 3ᵉ titres, puis par **0,2** à partir du 4ᵉ — exactement celui qu'il faut décrocher.
- **L'âge l'éteint** : ×0,35 après 34 ans, ×0,15 après 36. La Coupe du Monde, elle, n'en dépend pas — d'où une retraite à **36 ans**, bien plus tôt que pour le triplé.
- **Gagner le Mondial déclenche un second tirage** de Ballon d'Or dans la même saison (bonus +3, ou +5,5 avec le titre de meilleur joueur du tournoi). Les deux moitiés du défi se nourrissent l'une l'autre.

Profil : **France · Attaquant · Quartier populaire · Hygiène de pro · Agent ambitieux**. La France cumule le poids maximal (1,0), quatre clubs d'élite et le continent qui rapporte le plus au classement (+2,2 points contre +0,8 ailleurs) ; l'Argentine, malgré un poids CDM de 1,0, n'a aucun club d'élite. Attaquant et milieu sont à égalité, défenseur est éliminé (0,01 %).

**La règle d'abandon est ce qui rend la chasse jouable.** Mesuré sur 150 000 carrières : les 4,5 % de carrières **prodiges** fournissent 76 % des réussites, parce que `flags.prodigy` force le potentiel à 90-97 et que tout le reste bute sur la porte des 85 d'OVR. La chasse abandonne donc immédiatement toute carrière sans don précoce — **8× moins de saisons à jouer par badge** (2 280 contre 18 640), et une tentative écartée ne coûte pas une seule saison. Testées et battues : les coupures sur le potentiel brut (2 887 au mieux) et les contrôles de pic d'OVR à 22/24/26 ans (2 717 au mieux).

**~1 réussite / 1 200 carrières**, mais l'immense majorité est écartée d'emblée : comptez de l'ordre de **1 h 30 en Turbo**.

> Le badge n'est décerné qu'au terme d'une carrière menée à la retraite, et jamais si elle s'arrête sur blessure : une fois le défi acquis, la carrière est jouée jusqu'au bout.

## Mise à jour v10.3.1 (extension 1.5.0)

Le jeu est passé de la v9.9 à la v10.3.1. L'extension continuait de « marcher » en apparence, mais **trois de ses piliers étaient silencieusement morts** :

- **La sauvegarde n'était plus lue.** L'enveloppe est passée de `v: 1` à `v: 6` et l'extension testait la version à l'identique. `getCareer()` renvoyait `null` en permanence : plus aucun scoring conscient de la carrière, et les chasses ne fonctionnaient plus du tout. Le contrôle accepte désormais toute enveloppe versionnée, pour ne pas se recasser à la prochaine mise à jour.
- **La progression n'était plus lue** : `destinDeChampion_progress` est maintenant chiffrée avec le même codec que la sauvegarde. Les badges débloqués étaient donc invisibles, et une chasse ne s'arrêtait jamais toute seule.
- **Plus aucune carrière ne raccrochait.** Les boutons `#btn-continue-career` / `#btn-retire-now` ont disparu ; on raccroche via `#btn-retire`, dans le bandeau, débloqué à 34 ans et confirmé par une modale. Toutes les carrières couraient donc jusqu'à 42 ans. C'est la **seule** modale que l'autopilote s'autorise à confirmer, et uniquement celle qu'il vient lui-même d'ouvrir, dans une fenêtre de 4 secondes et à usage unique — toutes les autres effacent la carrière.
- **Les abandons de chasse rechargeaient la page pour rien.** Le jeu réécrit sa sauvegarde à *chaque* transition d'écran, depuis la carrière qu'il garde en mémoire. Or `location.reload()` est asynchrone : entre la suppression de la sauvegarde et le déchargement réel, un timer déjà armé la ressuscitait — et en Turbo, où les temporisations tombent à 10 ms, il y en a presque toujours un en vol. La carrière abandonnée réapparaissait donc sous « Reprendre » et l'autopilote repartait dessus. L'extension **mure** désormais la clé de sauvegarde avant de la supprimer, jusqu'au rechargement.

### Le volet international, réécrit

La Coupe du Monde n'est plus un tirage unique : c'est un tournoi en **cinq tours** (groupes → 8ᵉ → quart → demi → finale), avec 17 dilemmes de sélection et une économie propre — `selector` (confiance du sélectionneur), `standing` (statut dans le vestiaire), `natRole`, `tourMinutes`. L'extension ne connaissait aucun de ces cinq effets et les scorait à zéro : sur un dilemme, elle choisissait au hasard. Ils sont désormais pondérés d'après la formule de contribution du moteur (`selector` vaut deux fois `standing`, le rôle domine).

Le gain le plus net est ailleurs, sur **le clic le plus décisif du jeu** : le moment de la finale de Coupe du Monde. Le réussir vaut +25 points d'impact sur les cotes de la finale (−15 en cas d'échec) ; l'ancien scorer y appliquait un bonus plat identique à celui d'un derby, et se laissait donc séduire par les gains annexes. Résultat mesuré : sur les 16 variantes de finale, il choisissait une option **moins sûre que la meilleure dans 12 cas** — jusqu'à tenter un geste à 42 % de réussite là où un autre était à 60 %. La v1.5.0 prend systématiquement l'option la plus sûre.

> **Honnêteté sur les chiffres** : l'effet de ces poids sur le taux de titre mondial est **trop petit pour être mesuré** — 25 000 carrières par variante donnent 10,5 à 11,0 % de Coupes du Monde quels que soient les réglages, écarts tous dans le bruit. C'est mécanique : le moteur plafonne l'apport du joueur à ±3 points de pourcentage par tour. Ces changements sont des corrections de justesse, pas un levier statistique — le vrai levier de la Coupe du Monde reste la nationalité et le nombre de Mondiaux joués.

Corrigé au passage : les clubs **exotiques** (Arabie saoudite, États-Unis) étaient traités comme des clubs d'élite alors qu'ils **interdisent le Ballon d'Or** ; le multiplicateur de Coupe des Champions du Japon (×1,6) manquait à côté de ceux du Portugal et des Pays-Bas ; et le niveau de club était déduit de littéraux français, donc perdu si le jeu tournait en anglais — il est maintenant lu dans la table `LEVELS` vivante.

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
