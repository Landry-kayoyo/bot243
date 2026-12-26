# Bot243

Crée une application web en français, adaptée au mobile,
qui aide à trouver des projets open source de cybersécurité
utiles sur Kali Linux. N'intègre pas Telegram.

Fonctions :
- barre de recherche par sujet, avec des boutons rapides
  (osint, forensics, réseau, web, firewall) ;
- filtre par langage ;
- recherche via l'API publique de GitHub, sans dépôts
  archivés, triée par étoiles ;
- cartes affichant nom, description, étoiles, langage,
  licence, dernière mise à jour et lien GitHub ;
- avertissement si aucune licence n'est détectée ;
- favoris enregistrés dans le navigateur ;
- export des résultats en CSV.

Contraintes :
- pas de compte ni de base de données ;
- aucun jeton ou secret dans le code ;
- messages clairs en cas d'erreur, d'absence de résultat
  ou de limite de requêtes GitHub atteinte ;
- rappeler qu'il faut vérifier un projet avant de
  l'installer. Il doit mette le lien de chaque dépôt pour la télécharger directement sans passer sur githu



**Live app**: https://bot243.vercel.app


## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
