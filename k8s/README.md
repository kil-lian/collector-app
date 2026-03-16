# Déploiement Collector.shop sur Minikube

Ce guide explique comment déployer la stack complète (Postgres, RabbitMQ, 4 microservices NestJS) sur Minikube en local.

---

## Prérequis

| Outil | Version min | Installer |
|---|---|---|
| Docker Desktop | 4.x | [docs.docker.com](https://docs.docker.com/get-docker/) |
| Minikube | 1.32+ | [minikube.sigs.k8s.io](https://minikube.sigs.k8s.io/docs/start/) |
| kubectl | 1.28+ | [kubernetes.io/docs/tasks/tools](https://kubernetes.io/docs/tasks/tools/) |

---

## 1. Démarrer Minikube

```powershell
# Allouer suffisamment de ressources pour 6 pods + infra
minikube start --cpus=4 --memory=4096 --driver=docker
```

Vérifier que le cluster est opérationnel :
```powershell
kubectl get nodes
# NAME       STATUS   ROLES           AGE   VERSION
# minikube   Ready    control-plane   1m    v1.29.x
```

---

## 2. Activer les addons nécessaires

```powershell
# Contrôleur Ingress NGINX (routage HTTP des APIs)
minikube addons enable ingress

# Métriques (kubectl top pods, utile pour la soutenance)
minikube addons enable metrics-server
```

---

## 3. Construire les images Docker dans Minikube

Les images doivent être construites **à l'intérieur** du daemon Docker de Minikube pour être disponibles sans registry externe.

> **Depuis la racine du projet** (`c:\Users\killi\Downloads\CUBE 3 collector-app`) :

```powershell
minikube image build -t collector/auth-service:latest          ./auth-service
minikube image build -t collector/catalog-service:latest       ./catalog-service
minikube image build -t collector/orders-service:latest        ./orders-service
minikube image build -t collector/notifications-service:latest ./notifications-service
```

Vérifier que les images sont bien présentes :
```powershell
minikube image ls | Select-String "collector/"
```

---

## 4. Déployer la stack

Les manifests sont numérotés dans l'ordre de dépendance. Appliquer tout le dossier `k8s/` en une commande :

```powershell
kubectl apply -f k8s/
```

Ou en ordre explicite si vous souhaitez contrôler chaque étape :
```powershell
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/01-secrets.yaml
kubectl apply -f k8s/02-postgres.yaml
kubectl apply -f k8s/03-rabbitmq.yaml
# Attendre que Postgres et RabbitMQ soient Ready avant les services
kubectl wait --namespace collector --for=condition=ready pod -l app=postgres   --timeout=120s
kubectl wait --namespace collector --for=condition=ready pod -l app=rabbitmq   --timeout=120s
kubectl apply -f k8s/04-auth-service.yaml
kubectl apply -f k8s/05-catalog-service.yaml
kubectl apply -f k8s/06-orders-service.yaml
kubectl apply -f k8s/07-notifications-service.yaml
kubectl apply -f k8s/08-ingress.yaml
```

---

## 5. Vérifier l'état des pods

```powershell
kubectl get pods -n collector -w
```

Résultat attendu (tous `Running`) :
```
NAME                                    READY   STATUS    RESTARTS
auth-service-xxxxxxxxx-xxxxx            1/1     Running   0
catalog-service-xxxxxxxxx-xxxxx         1/1     Running   0
catalog-service-xxxxxxxxx-yyyyy         1/1     Running   0
notifications-service-xxxxxxxxx-xxxxx   1/1     Running   0
orders-service-xxxxxxxxx-xxxxx          1/1     Running   0
postgres-xxxxxxxxx-xxxxx                1/1     Running   0
rabbitmq-xxxxxxxxx-xxxxx                1/1     Running   0
```

> Les microservices peuvent redémarrer 1-2 fois le temps que Postgres et RabbitMQ soient prêts. C'est normal — K8s relance automatiquement.

---

## 6. Configurer le fichier hosts (Ingress)

Récupérer l'IP de Minikube :
```powershell
minikube ip
# Exemple : 192.168.49.2
```

Ajouter dans `C:\Windows\System32\drivers\etc\hosts` (en tant qu'administrateur) :
```
192.168.49.2   collector.local
```

> Remplacer `192.168.49.2` par l'IP réelle retournée par `minikube ip`.

---

## 7. Tester les APIs via l'Ingress

```powershell
# Health check auth
curl http://collector.local/api/auth/me

# Lister les items du catalogue
curl http://collector.local/api/catalog/items

# Interface management RabbitMQ (NodePort direct)
# http://<minikube ip>:31672  (user: collector_broker / X9k!mR2v@Lp7qZwN)
Start-Process "http://$(minikube ip):31672"
```

---

## 8. Lancer le frontend (hors K8s)

Le frontend tourne localement avec Vite, qui proxifie les appels API vers l'Ingress :

```powershell
cd frontend
npm run dev
# → http://localhost:5173
```

Le `vite.config.ts` proxifie `/api/*` vers `http://127.0.0.1:3004/3001/3002/3003`.  
Pour pointer vers l'Ingress Minikube plutôt que Docker, modifier `vite.config.ts` :
```typescript
proxy: {
  '/api/auth':          { target: 'http://collector.local', changeOrigin: true },
  '/api/catalog':       { target: 'http://collector.local', changeOrigin: true },
  '/api/orders':        { target: 'http://collector.local', changeOrigin: true },
  '/api/notifications': { target: 'http://collector.local', changeOrigin: true },
},
```

---

## 9. Commandes utiles

```powershell
# Logs d'un service
kubectl logs -n collector -l app=auth-service --tail=50 -f

# Shell dans un pod
kubectl exec -n collector -it deploy/auth-service -- sh

# Redéployer après rebuild d'image
minikube image build -t collector/catalog-service:latest ./catalog-service
kubectl rollout restart deployment/catalog-service -n collector

# Consommation ressources (nécessite metrics-server)
kubectl top pods -n collector

# Scaler catalog-service à 3 replicas
kubectl scale deployment catalog-service --replicas=3 -n collector
```

---

## 10. Nettoyage

```powershell
# Supprimer tous les objets K8s du namespace
kubectl delete namespace collector

# Ou supprimer seulement les manifests appliqués
kubectl delete -f k8s/

# Arrêter Minikube (les volumes PVC sont préservés)
minikube stop

# Tout supprimer (cluster + volumes)
minikube delete
```

---

## Architecture dans le cluster

```
┌─────────────────────────────────────────────────┐
│             Namespace : collector                │
│                                                  │
│  ┌──────────┐    ┌──────────────────────────┐   │
│  │ Ingress  │───▶│  auth-service:3004       │   │
│  │  NGINX   │    │  catalog-service:3001 x2 │   │
│  │          │───▶│  orders-service:3002     │   │
│  │          │───▶│  notifications-svc:3003  │   │
│  └──────────┘    └──────────────────────────┘   │
│                          │                       │
│              ┌───────────┴──────────┐            │
│              ▼                      ▼            │
│        ┌──────────┐          ┌──────────┐       │
│        │ postgres │          │ rabbitmq │       │
│        │  PVC 2Gi │          │  PVC 1Gi │       │
│        └──────────┘          └──────────┘       │
└─────────────────────────────────────────────────┘
         ▲
         │ Vite proxy (local)
    localhost:5173 (frontend npm run dev)
```

## Structure des fichiers

```
k8s/
├── 00-namespace.yaml          # Namespace "collector"
├── 01-secrets.yaml            # Credentials Postgres, RabbitMQ, JWT (stringData)
├── 02-postgres.yaml           # ConfigMap init SQL + PVC + Deployment + Service
├── 03-rabbitmq.yaml           # PVC + Deployment + Service (NodePort 31672)
├── 04-auth-service.yaml       # Deployment + Service (port 3004)
├── 05-catalog-service.yaml    # Deployment x2 + Service (port 3001)
├── 06-orders-service.yaml     # Deployment + Service (port 3002)
├── 07-notifications-service.yaml  # Deployment + Service (port 3003)
└── 08-ingress.yaml            # NGINX Ingress → collector.local/api/*
```
