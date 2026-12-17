<div align="center">

<img src="assets/logo.svg" width="88" height="88" alt="ASCII Shark Logo" />

# ASCII Shark

Des requins en ASCII et des ondes au clic en arrière-plan pour Antigravity, DeepSeek Harness, Claude Desktop et Codex.

[**简体中文**](./README.md) · [**English**](./README.en.md) · [**日本語**](./README.ja.md) · [**Français**](./README.fr.md)

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--only-2563eb?style=flat-square" alt="License: GPL-3.0-only" /></a>
  <img src="https://img.shields.io/badge/Clients-Antigravity%20%7C%20DSH%20%7C%20Claude%20%7C%20Codex-0f172a?style=flat-square" alt="Supported Clients" />
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-1e293b?style=flat-square" alt="Platform: Windows" />
  <a href="./NOTICE"><img src="https://img.shields.io/badge/Attribution-NOTICE-7c3aed?style=flat-square" alt="Attribution Notice" /></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hero-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/hero-light.png" />
  <img src="assets/screenshots/hero-dark.png" width="100%" alt="Aperçu ASCII Shark" />
</picture>

<sub>Rendu hors ligne depuis le code de ce dépôt — aucune vraie conversation.</sub>

</div>

> Note : projet communautaire indépendant sous licence `GPL-3.0-only`, sans lien officiel avec Anthropic, Google, OpenAI, DeepSeek, ni les auteurs d'`ascii-sharks` et d'`Obsidian Prism`.

---

## En bref

Ce dépôt adapte l'océan ASCII de [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) pour quatre clients IA de bureau, avec en plus les ondulations en caractères au clic reprises d'[Obsidian Prism](https://github.com/RMvdesi/obsidian-prism). La couche reste transparente aux clics (`pointer-events: none`) et suit automatiquement le thème clair ou sombre du client.

Quatre éditions sont réunies ici :

- **Google Antigravity** ([`packages/antigravity`](./packages/antigravity)) : version complète avec panneau de réglages, injectée via Sidecar + CDP sans toucher aux fichiers ASAR.
- **DeepSeek Harness (DSH)** ([`packages/dsh`](./packages/dsh)) : version complète, intégrée directement dans Paramètres → ASCII ocean.
- **Claude Desktop** ([`packages/claude`](./packages/claude)) : **version complète** (compatible avec l'espace Claude Code intégré), basée sur une fenêtre Electron transparente liée via Win32 (`koffi`) sans modifier `app.asar` ni ouvrir de port CDP, avec bouton flottant dans la fenêtre, panneau de réglages en direct, icône de barre des tâches et 3 préréglages.
- **Codex Desktop** ([`packages/codex`](./packages/codex)) : **version encore incomplète** (voir ci-dessous).

### État actuel de la version Codex

La version Codex se limite pour l'instant au minimum fonctionnel : 5 requins par défaut qui suivent la fenêtre, thème clair/sombre DWM, ondes au clic et pause via `Ctrl+Alt+Shift+O`. Elle **n'a pas encore d'interface de configuration** ni d'éditeur par requin — pour changer l'opacité, la vitesse ou les ondes, il faut éditer `data/settings.json` à la main ou passer des options en ligne de commande. Testée uniquement sur un seul écran Windows. Pour tout régler confortablement, utilisez plutôt la version Antigravity, DSH ou Claude Desktop.

---

## Comparatif

| | Google Antigravity (`packages/antigravity`) | DeepSeek Harness (`packages/dsh`) | Claude Desktop (`packages/claude`) | Codex Desktop (`packages/codex`) |
| :--- | :--- | :--- | :--- | :--- |
| État | Complète | Complète | Complète | Aperçu (sans interface de réglage) |
| Intégration | Démon Sidecar + CDP | Plugin Cordis natif (`client.js`) | Fenêtre Electron transparente + Win32 | Fenêtre Electron transparente + Win32 |
| Requins | Jusqu'à 8 requins (8 espèces), taille et teinte par requin | Identique | Identique (5 requins ambre chaud par défaut) | 5 requins fixes par défaut |
| Apparence & ondes | Densité des poissons, opacité, teinte d'encre, vitesse, taille de grille, ondes | Identique | Identique (+ 3 préréglages, choix du thème et position du bouton) | `data/settings.json` ou options CLI uniquement |
| Accès aux réglages | `Ctrl+Alt+Shift+S` ou carte Paramètres → Apparence | Paramètres → ASCII ocean | Bouton requin dans Claude / `Ctrl+Alt+Shift+S` / icône de zone de notification | Aucun (`Ctrl+Alt+Shift+O` pause/reprise) |
| Fichier de config | `~/.gemini/config/ascii-shark.json` (sync multi-fenêtres) | `localStorage` (`dsh-ascii-shark.settings.v1`) | `packages/claude/data/settings.json` | `packages/codex/data/settings.json` |

---

## Aperçu Claude Desktop

Les pigments en thème clair sont calibrés pour garder des teintes nettes (ambre, corail, sarcelle, indigo, violet) sur le fond blanc chaud (`#FCFCFB`) de Claude Desktop, avec un panneau flottant ouvrable directement depuis le coin inférieur droit :

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/claude-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/claude-light.png" />
    <img src="assets/screenshots/claude-light.png" width="100%" alt="Aperçu Claude Desktop ASCII Shark" />
  </picture>
</p>

<p align="center">
  <img src="assets/screenshots/claude-settings-light.png" width="460" alt="Panneau de réglages Claude Desktop ASCII Shark" />
</p>

---

## Personnalisation (Antigravity, DSH & Claude Desktop)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/settings-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/settings-light.png" />
    <img src="assets/screenshots/settings-dark.png" width="100%" alt="Panneau de réglages ASCII Shark" />
  </picture>
</p>

Tout s'applique en direct, sans recharger la fenêtre :

- **Requins** : 5 par défaut (Marteau 100 %, Classique 86 %, Classique 77 %, Nourrice 84 %, Mako 70 %). Ajoutez ou supprimez jusqu'à 8 requins parmi 8 espèces (Classique, Marteau, Grand marteau, Tigre, Zèbre, Mako, Renard, Nourrice) ; chaque ligne s'ouvre pour régler sa taille (50–160 %) et sa teinte (Originale, Sarcelle, Indigo, Violet, Ambre, Corail).
- **Poissons et rendu** : densité 0–200 %, opacité 0–100 % (24 % par défaut), teinte d'encre (thème, 5 couleurs ou sélecteur libre), vitesse 40–200 % et échelle de grille 75–140 %.
- **Ondes au clic** : actives par défaut à 40 % avec atténuation sur la zone de lecture, désactivables séparément. Sous Antigravity, si l'ondulation d'Obsidian Prism tourne déjà, le panneau affiche un rappel pour éviter d'empiler les deux.

### Les 8 espèces de requins

Aperçu rendu directement par le moteur ASCII du dépôt (teinte d'origine) pour choisir votre banc plus facilement :

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/species-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/species-light.png" />
    <img src="assets/screenshots/species-dark.png" width="100%" alt="Les 8 espèces de requins ASCII" />
  </picture>
</p>

- `classic` et `mako` ont une silhouette élancée (`mako` est plus effilé et plus bleu) ;
- `hammerhead` et `greathammer` se distinguent par leur tête en T (`greathammer` est plus large) ;
- `tiger` porte des rayures sombres, `zebra` est plus fin dans des tons sable, `nurse` a des nageoires plus rondes et `thresher` possède une très longue queue en fouet.

---

## Installation et désinstallation

Téléchargez l'archive voulue sur [GitHub Releases](https://github.com/CryingCamel/Ascii-Shark/releases) ou clonez le dépôt.

### 1. Google Antigravity (`packages/antigravity`)

```powershell
cd packages\antigravity
pwsh -File .\Install.ps1
```

- Installe le plugin dans `%USERPROFILE%\.gemini\config\plugins\ascii-shark` et conserve la configuration dans `%USERPROFILE%\.gemini\config\ascii-shark.json` (`-ResetConfig` pour réinitialiser).
- Requiert le port CDP d'Antigravity (`--remote-debugging-port=0` à la fin de la cible du raccourci si Obsidian Prism n'est pas installé).
- Ouvrez le panneau avec `Ctrl+Alt+Shift+S` ou via **Paramètres → Apparence** ; pause/reprise avec `Ctrl+Alt+Shift+O`. Désinstallation : `pwsh -File .\Uninstall.ps1`.

### 2. DeepSeek Harness (`packages/dsh` / npm `dsh-ascii-shark`)

- **Marché de plugins (recommandé)** : **Paramètres → Plugins**, cherchez `dsh-ascii-shark`, installez, activez et rechargez (`Ctrl+R`).
- **Web** : `dsh plugin --profile web add dsh-ascii-shark`
- **Dossier local** : exécutez `pwsh -File .\Install.ps1` dans `packages\dsh`, puis sélectionnez ce dossier dans *Installer depuis un dossier local*.

### 3. Claude Desktop (`packages/claude`)

```powershell
cd packages\claude
pwsh -File .\Install.ps1
```

- Ne modifie jamais `app.asar` et ne nécessite pas `--remote-debugging-port`. Suit la fenêtre principale de Claude Desktop (y compris l'onglet Claude Code) en ignorant les sous-processus CLI sans interface (ajoutez `-ChinaMirror` pour `npmmirror` ou `-NoAutoStart` pour ne pas enregistrer la tâche de démarrage).
- Ouvrez les réglages via le bouton requin discret en bas à droite de Claude (déplaçable en bas à gauche ou masquable ; clic droit pour mettre en pause), `Ctrl+Alt+Shift+S` ou la barre des tâches. Désinstallation : `pwsh -File .\Uninstall.ps1`.

### 4. Codex Desktop (`packages/codex`)

```powershell
cd packages\codex
pwsh -File .\Install.ps1
```

- Installe les dépendances, compile le rendu et crée la tâche `CodexAsciiOcean`. Rappel : pas d'interface de réglage pour l'instant (`Ctrl+Alt+Shift+O` pour mettre en pause ou `data/settings.json`). Désinstallation : `pwsh -File .\Uninstall.ps1`.

---

## Licence et crédits

Le moteur marin vient d'[stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) (MIT, Copyright © 2026 drewdi, commit `a0074c16`), mais les quatre éditions embarquent `ripple-core.js` d'[RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism) 1.0.7 (**GPL-3.0-only + Section 7**, Copyright © 2026 RMvdesi). L'ensemble est donc distribué sous **GPL-3.0-only** avec tout le code source correspondant. Voir [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE) et [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).
