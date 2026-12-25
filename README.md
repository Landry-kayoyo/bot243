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

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://bot243.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/175f6734-d3bf-4f6b-9ce9-f994892a0468).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
