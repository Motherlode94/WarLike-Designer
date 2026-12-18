# WarLike Designer

Éditeur graphique dans le navigateur pour les visuels d'un projet musical ou créatif : pochettes, affiches, bannières, publications. Version 0.1.0 — une première version, volontairement simple.

Une page web sans dépendance ni serveur. **Les documents et les images restent dans le navigateur** : rien n'est envoyé.

## Ce que fait l'éditeur

- **Formats prêts** : pochette 3000 × 3000, publication carrée, story, bannière, affiche A3, miniature vidéo ; taille libre jusqu'à 8000 px.
- **Calques** : texte, rectangle, ellipse, image (PNG, JPEG ou WEBP, 6 Mo au plus, intégrée au document).
- **Sur la page** : cliquer pour sélectionner, glisser pour déplacer, poignée pour redimensionner (Maj garde les proportions), flèches pour ajuster au pixel (Maj : 10 px).
- **Propriétés** : position, taille, rotation, opacité ; remplissage, contour, coins arrondis ; police, taille, gras, italique, alignement, interligne, couleur.
- **Ordre et visibilité** des calques, duplication (Ctrl+D), suppression, **annuler / rétablir** (Ctrl+Z, Ctrl+Maj+Z).
- **Export PNG** à la taille réelle du document et **export SVG**.
- **Projet** : enregistrement automatique dans le navigateur, et fichier de projet à enregistrer ou rouvrir.

## Démarrer

```sh
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. La page se déploie telle quelle sur un hébergement statique (Cloudflare Pages : aucune commande de build, racine du dépôt) ; `_headers` y applique une Content-Security-Policy qui n'autorise que les fichiers du site.

## Limites de cette version

- **Polices** : quatre familles génériques, dessinées avec les polices de l'appareil. Aucune police n'est chargée ni intégrée : un même document peut donc s'afficher et s'exporter différemment d'un appareil à l'autre.
- **Texte** : pas de retour à la ligne automatique (les lignes se coupent à la main), pas de contour ni d'ombre.
- Pas de dégradés, de masques, de filtres, de groupes, de guides ni d'alignement magnétique. Une seule poignée de redimensionnement ; la rotation se règle dans les propriétés.
- Pas de CMJN ni de profil couleur : l'export est en RVB, à vérifier avec l'imprimeur pour une affiche.
- Un document lourd en images peut dépasser ce que le navigateur accepte de garder ; l'éditeur le signale et le fichier de projet reste la sauvegarde sûre.
- Les noms de fichiers exportés sont réduits aux lettres sans accent.
- Essayé dans Chromium uniquement.

## Vérifier une modification

Node.js 22 ou plus récent.

```sh
npm test                 # règles du document et dessin SVG (src/model.mjs)
npm install --no-save playwright && npx playwright install chromium
npm run test:browser     # l'éditeur dans Chromium : export PNG relu au pixel, glisser, annuler, projet
```

## Organisation

| Fichier | Rôle |
| --- | --- |
| `src/model.mjs` | Le document : calques, bornes, lecture vérifiée d'un fichier, sélection au clic, dessin en SVG, annuler/rétablir. Fonctions pures, testées sous Node. |
| `app.mjs`, `index.html`, `style.css` | La page : affichage, pointeur, clavier, exports. |

Le dessin est un SVG produit par `toSvg` : il sert à l'aperçu, à l'export SVG et, rendu dans un canevas, à l'export PNG. Un fichier ouvert est revérifié en entier ; seules des images intégrées sont acceptées, jamais un lien vers l'extérieur, et le texte saisi est toujours échappé.
