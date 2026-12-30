# Mes classeurs

Appli pour ranger ses papiers scannés. Tout reste sur l'appareil, chiffré.
Ne mettez **jamais** vos papiers ni vos sauvegardes dans ce dépôt : il est public.

## Mettre en ligne avec GitHub Pages

1. github.com : New repository, nom `mes-classeurs`, Public, Create repository.
2. « uploading an existing file » : choisir **tous** les fichiers de ce dossier, puis Commit changes.
3. Settings, Pages, Source : Deploy from a branch. Branche `main`, dossier `/ (root)`, Save.
4. Après quelques minutes : https://VOTRE-NOM.github.io/mes-classeurs/
5. Dans Chrome : menu ⋮, Ajouter à l'écran d'accueil, Installer.

## Mettre à jour

Envoyer les nouveaux fichiers par-dessus les anciens. Dans `sw.js`, `VERSION` doit changer à chaque fois.
Garder toujours la même adresse : une autre adresse ouvre un classeur vide.

## Fichiers

- `index.html` : écrans et styles
- `app.js` : fonctionnement
- `coffre.js` : chiffrement (AES-256-GCM, code dérivé par PBKDF2-SHA-256, 600 000 tours)
- `sw.js` : hors ligne et partage depuis une autre appli
- `pdf.min.js`, `pdf.worker.min.js` : PDF.js, licence Apache 2.0
- `fflate.js` : ZIP, licence MIT
- `barlow*.woff2` : police Barlow, licence OFL
