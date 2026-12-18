# Règles du dépôt — WarLike Designer

## Ce dépôt

Un éditeur graphique dans le navigateur pour affiches, pochettes et logos : calques, export PNG et SVG, fichier de projet `.wdesign.json`. Le modèle du document est dans `src/model.mjs` (fonctions pures), l'affichage dans `app.mjs`.

## Avant de proposer un changement

```sh
npm test                 # modèle du document, export SVG, historique
npm run test:browser     # parcours complet, export PNG comparé au pixel
```

## Interdit ici

- Changer le format du document sans numéro de version ni migration : les projets déjà enregistrés et les fichiers `.wdesign.json` doivent se rouvrir (WL-DATA-001). Clé à protéger : `warlike.designer.v1`.
- Accepter un fichier sur la foi de son extension : un projet importé est revérifié champ par champ, et une image n'est acceptée que comme PNG, JPEG ou WEBP intégré au document (WL-WEB-003).
- Écrire dans un SVG du texte non échappé (WL-WEB-006).
- Polices, images ou scripts chargés depuis un autre site (WL-WEB-004) ; toute police ajoutée est copiée ici avec sa licence (WL-REPO-004).
- Modèles ou exemples qui reprennent un logo, une pochette ou une marque existante.
- Script ou style écrit dans la page : la politique est `script-src 'self'`.

## Autorisations

- Travail sur branche dédiée ; cinq pull requests ouvertes au plus (WL-PR-005).
- Ouvrir une PR, fusionner, modifier `main`, déployer : autorisation explicite du propriétaire (WL-PR-006).

## Règles communes

Ce dépôt suit la bible de production WarLike (dépôt `WarLike-Bible-`). Quand les capacités changent, le README et la version changent dans la même PR (WL-WORK-004).
