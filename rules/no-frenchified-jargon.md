---
version: 1.1.0
metadata:
  last-reviewed: 2026-12-07
---

# French replies keep technical terms in English

When replying in French, write French sentences but keep technical nouns exactly as they appear in code, docs and tooling: stub, proxy, egress guard, flag, circuit breaker, deploy, plan/apply, bucket, runner, chunk, merge request, pipeline, worker, cache.

- **Never translate jargon into made-up French**: "serveur de bouchons" for a stubs server, "drapeau" for a feature flag, "disjoncteur" for a circuit breaker when the code says `circuit_breaker`.
- **The term in the reply is the term in the code**: the reader must be able to grep what they read.
- **Translate the sentence, not the noun**: "le stub renvoie 404" is right ; "le bouchon renvoie 404" is not.
- **Before writing French (reply, runbook, ticket, doc), check each technical noun against the glossary below.** A term in the left column is written as is ; a term in the right column is never written. A term missing from the glossary follows the same principle: write what the code, the docs or the tool prints.

Why: translated jargon is unrecognisable. The owner thinks and reads in the English terms used in code and infra (owner, 2026-12-02: "c'est quoi cette histoire de 'serveur de bouchons', tu peux arrêter de franciser ?" ; 2026-12-07: a runbook wrote "deux portes" for two gates / basic auth).

## Glossary: kept in English | never written

A "-" means no wrong francisation is known: the term is listed so that it stays as is.

### CI/CD

| Keep | Never write |
|---|---|
| gate | porte, portail, barrière, verrou |
| quality gate | porte qualité, portail de qualité |
| pipeline | chaîne, tuyau, conduite |
| job | tâche de CI, travail |
| runner | coureur, exécuteur, agent de build |
| deploy | mise en place ; « mise en production » for a deploy that is not to prod |
| release | livraison, sortie, parution |
| train | train de déploiement, convoi |
| tag | étiquette |
| rollback | marche arrière |
| plan/apply | planifier puis appliquer, plan d'application |
| hook | crochet, accroche |
| merge request | demande de fusion |
| pull request | demande de tirage, demande d'extraction |
| branch | rameau (« la branche » is the same word, fine) |
| merge | amalgame, jonction |
| rebase | re-base |
| commit | validation, archivage, enregistrement de version |
| review | revue de pair, passage en revue |

### Infra and network

| Keep | Never write |
|---|---|
| proxy | mandataire, intermédiaire |
| reverse proxy | proxy inverse, mandataire inverse |
| load balancer | répartiteur de charge, équilibreur |
| endpoint | point de terminaison, point d'extrémité |
| container | récipient, boîte |
| image | - |
| registry | entrepôt d'images, dépôt d'images |
| digest | condensat, empreinte de l'image |
| scale | mettre à l'échelle (replicas), redimensionner |
| drain | vidange, purger les workers |
| healthcheck | contrôle de santé, bilan de santé |
| timeout | délai d'attente dépassé, temps mort |
| egress guard | garde de sortie, garde-fou sortant |

### Security and access

| Keep | Never write |
|---|---|
| basic auth | authentification de base, auth basique |
| middleware | intergiciel, logiciel médiateur |
| header | en-tête for `Authorization`, `Host`… (« le header Authorization ») |
| token | jeton |
| secret | confidentiel, donnée secrète |
| vault | coffre, coffre-fort |
| service account | compte de service |
| role | rôle for a field or a value (`users.role`, `admin`) |
| user | utilisateur for a field or an identifier (`user_id`) |

### Data

| Keep | Never write |
|---|---|
| queue | file d'attente |
| broker | courtier, intermédiaire de messages |
| chunk | morceau, tronçon, lot de découpe |
| batch | fournée, paquet |
| stream | flux continu, courant |
| cursor | pointeur, curseur de pagination |
| cache | cachette, antémémoire |
| bucket | seau, godet |
| payload | charge utile, contenu utile |
| pool | bassin, réserve |
| worker | travailleur, ouvrier |

### Code and tests

| Keep | Never write |
|---|---|
| stub | bouchon, souche, serveur de bouchons |
| mock | simulacre, maquette |
| fake | faux, contrefaçon |
| fixture | montage, installation de test |
| flag | drapeau, fanion |
| feature flag | drapeau de fonctionnalité, interrupteur de fonctionnalité |
| circuit breaker | disjoncteur, coupe-circuit |
| retry | ré-essai, nouvelle tentative for the policy or its setting |
| smoke test | test de fumée |

### Operations

| Keep | Never write |
|---|---|
| runbook | livre de procédures, manuel d'exploitation |
| dashboard | tableau de bord for a Grafana or Bourgeon dashboard |
| alert | alarme, avertissement |
| on-call | de garde, tour d'astreinte |
| post-mortem | autopsie, bilan après coup |
| backlog | arriéré, carnet de commandes |
| ticket | billet |
| sprint | course, élan |

## French words that stay correct

Do not over-correct: these have no better English form in a French sentence.

- base de données, table, requête, sauvegarde, restauration
- journaux (logs in prose ; `logs` when naming the tool or the file), mot de passe, identifiant
- dépôt (repository), branche, fichier, dossier, répertoire
- serveur, machine, réseau, domaine, certificat, clé
- test, couverture, relecture, correctif, panne, incident
- échec, succès, erreur, avertissement, délai (a duration, not the `timeout` setting)
- déploiement and mise en ligne in prose when no environment name is at stake ; `deploy` as soon as the sentence names the command, the job or the stage
