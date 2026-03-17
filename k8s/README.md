# Déploiement Collector.shop sur Minikube

Stack : Postgres, RabbitMQ, 4 microservices NestJS — driver Docker, Ingress NGINX, namespace `collector`.

---

## Architecture

```
localhost:5173 (frontend Vite)
        │ proxy /api/*
        ▼
┌─────────────────────────────────────────┐
│           Namespace : collector          │
│                                          │
│  Ingress NGINX (collector.local:80)      │
│     │                                    │
│     ├──▶ auth-service:3004       x1      │
│     ├──▶ catalog-service:3001    x2      │
│     ├──▶ orders-service:3002     x1      │
│     └──▶ notifications-svc:3003  x1      │
│               │                          │
│     ┌─────────┴──────────┐              │
│     ▼                    ▼              │
│  postgres (PVC 2Gi)  rabbitmq (PVC 1Gi) │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│           Namespace : monitoring         │
│                                          │
│  Promtail (DaemonSet) ──▶ Loki          │
│  Prometheus ────────────────────────┐   │
│                                     ▼   │
│                               Grafana :32000 │
└─────────────────────────────────────────┘
        ↑ collecte logs et métriques
        │ depuis namespace collector
```

**Point d'accès unique** : `https://collector.local/api/*` via `minikube tunnel` (TLS via cert-manager)  
**Frontend** : `http://localhost:5173` (Vite, hors cluster)  
**Grafana** : `minikube service grafana -n monitoring` (login : `admin` / `Grafana2024!`)  
**Métriques Prometheus** : `https://collector.local/metrics` (catalog-service uniquement, scraped par Prometheus)

---

## Structure des manifests

```
k8s/
├── 00-namespace.yaml             # Namespace "collector"
├── 01-secrets.yaml               # Credentials Postgres, RabbitMQ, JWT
├── 02-postgres.yaml              # PVC + Deployment + Service
├── 03-rabbitmq.yaml              # PVC + Deployment + Service (NodePort 31672)
├── 04-auth-service.yaml          # Deployment + Service (port 3004)
├── 05-catalog-service.yaml       # Deployment x2 + Service (port 3001) – annot. Prometheus
├── 06-orders-service.yaml        # Deployment + Service (port 3002)
├── 07-notifications-service.yaml # Deployment + Service (port 3003)
├── 08-ingress.yaml               # NGINX Ingress HTTPS → collector.local + TLS cert-manager
└── 09-cert-manager-issuer.yaml   # ClusterIssuer + CA + Certificate TLS (collector.local)

monitoring-values.yaml            # Helm values : Loki + Promtail + Grafana + Prometheus
```

---

## Premier démarrage (une seule fois)

```powershell
# 1. Démarrer Minikube avec les ressources nécessaires
minikube start --cpus=4 --memory=6144 --driver=docker

# 2. Activer les addons
minikube addons enable ingress
minikube addons enable metrics-server

# 3. Installer cert-manager (CRDs + controller)
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.15.3/cert-manager.yaml

# 4. Attendre que cert-manager soit prêt
kubectl wait --namespace cert-manager `
  --for=condition=Ready pod --selector=app.kubernetes.io/instance=cert-manager `
  --timeout=120s

# 5. Ajouter collector.local dans le fichier hosts (PowerShell admin)
Add-Content -Path "C:\Windows\System32\drivers\etc\hosts" -Value "127.0.0.1   collector.local"
```

---

## Build et déploiement

> **Important** : `minikube docker-env | Invoke-Expression` doit précéder chaque `docker build`
> dans un nouveau terminal. Les images sont buildées directement dans le daemon interne de Minikube.

```powershell
# 1. Pointer Docker vers Minikube
minikube docker-env | Invoke-Expression

# 2. Builder toutes les images
docker build -t collector/auth-service:latest          ./auth-service
docker build -t collector/catalog-service:latest       ./catalog-service
docker build -t collector/orders-service:latest        ./orders-service
docker build -t collector/notifications-service:latest ./notifications-service

# 3. Déployer les manifests K8s (cert-manager doit déjà être installé)
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/01-secrets.yaml
kubectl apply -f k8s/02-postgres.yaml
kubectl apply -f k8s/03-rabbitmq.yaml
kubectl apply -f k8s/04-auth-service.yaml
kubectl apply -f k8s/05-catalog-service.yaml
kubectl apply -f k8s/06-orders-service.yaml
kubectl apply -f k8s/07-notifications-service.yaml
kubectl apply -f k8s/09-cert-manager-issuer.yaml   # ClusterIssuer + Certificate TLS
kubectl apply -f k8s/08-ingress.yaml               # Ingress HTTPS (après cert-manager ready)

# Ou en une commande (cert-manager doit être installé avant)
kubectl apply -f k8s/

# 4. Vérifier que le certificat TLS est émis (Ready=True, ~30s après apply)
kubectl get certificate -n collector
kubectl describe certificate collector-tls -n collector

# 5. Suivre le démarrage (Ctrl+C pour quitter le watch)
kubectl get pods -n collector -w
```

Résultat attendu (attendre ~1 min) :
```
NAME                                     READY   STATUS    RESTARTS
auth-service-xxxxxxxxx-xxxxx             1/1     Running   0
catalog-service-xxxxxxxxx-xxxxx          1/1     Running   0
catalog-service-xxxxxxxxx-yyyyy          1/1     Running   0
notifications-service-xxxxxxxxx-xxxxx    1/1     Running   0
orders-service-xxxxxxxxx-xxxxx           1/1     Running   0
postgres-xxxxxxxxx-xxxxx                 1/1     Running   0
rabbitmq-xxxxxxxxx-xxxxx                 1/1     Running   0
```

> Les microservices redémarrent 1-2 fois le temps que Postgres/RabbitMQ soient prêts — c'est normal.

---

## Démarrage quotidien

```powershell
# Terminal 1 — admin, laisser tourner toute la session
minikube tunnel

# Terminal 2 — vérifier l'état
kubectl get pods -n collector

# Terminal 2 — lancer le frontend
cd frontend && npm run dev
# → http://localhost:5173
```

## Nettoyage et rebuild complet

```powershell
# Supprimer tous les objets K8s (garde le cluster Minikube)
kubectl delete -f k8s/

# (Optionnel) Supprimer les images pour forcer un rebuild sans cache
minikube docker-env | Invoke-Expression
docker rmi collector/auth-service:latest \
           collector/catalog-service:latest \
           collector/orders-service:latest \
           collector/notifications-service:latest

# Repartir de zéro (détruit le cluster entier)
minikube delete
minikube start --cpus=4 --memory=4096 --driver=docker
minikube addons enable ingress
minikube addons enable metrics-server
```

---

## Scaler les replicas (workers)

Scaler depuis la ligne de commande (temporaire, jusqu'au prochain `kubectl apply`) :

```powershell
# Augmenter catalog-service à 3 replicas
kubectl scale deployment catalog-service --replicas=3 -n collector

# Revenir à 1 replica
kubectl scale deployment catalog-service --replicas=1 -n collector
```

Pour rendre le scaling permanent, modifier `replicas:` dans le manifest YAML correspondant
puis réappliquer :

```powershell
# Exemple : éditer k8s/05-catalog-service.yaml → replicas: 3
kubectl apply -f k8s/05-catalog-service.yaml
```

---

## Suivre les pods et ressources

```powershell
# État de tous les pods (live)
kubectl get pods -n collector -w

# Consommation CPU / mémoire par pod
kubectl top pods -n collector

# Logs en direct d'un service
kubectl logs -n collector -l app=auth-service --tail=50 -f
kubectl logs -n collector -l app=catalog-service --tail=50 -f

# Détail d'un pod (utile pour diagnostiquer un crash)
kubectl describe pod -n collector <nom-du-pod>

# Shell dans un pod
kubectl exec -n collector -it deploy/auth-service -- sh
```

---

## Monitoring — Grafana, Loki, Prometheus

La stack de monitoring tourne dans un namespace dédié `monitoring` et collecte
automatiquement les **logs** (Loki + Promtail) et les **métriques** (Prometheus) de tous
les pods du namespace `collector`.

### Ouvrir Grafana

```powershell
# Crée un tunnel et ouvre Grafana dans le navigateur (URL du type http://127.0.0.1:<port>)
minikube service monitoring-grafana -n monitoring
```

> L'URL change à chaque lancement (ex: `http://127.0.0.1:21342`). C'est normal avec le
> driver Docker — utiliser toujours l'URL affichée dans le terminal, pas `192.168.49.2:32000`.

**Login :** `admin` / `Grafana2024!`

---

### Grafana — Guide pas à pas

#### 1. Explorer les logs (Loki)

1. Dans le menu gauche → icône **boussole** → **Explore**
2. En haut à gauche, sélectionner la datasource **Loki**
3. Cliquer sur **Code** (pas Builder) pour saisir une query directement
4. Coller une query ci-dessous → **Run query** (bouton bleu en haut à droite)

**Queries logs à copier-coller (une seule à la fois, sans les titres) :**

Tous les logs de l'application :
```
{namespace="collector"}
```

Logs d'un service spécifique :
```
{namespace="collector", app="auth-service"}
```
```
{namespace="collector", app="catalog-service"}
```
```
{namespace="collector", app="orders-service"}
```
```
{namespace="collector", app="notifications-service"}
```

Uniquement les erreurs (tous services) :
```
{namespace="collector"} |= "error"
```

Erreurs d'un service précis :
```
{namespace="collector", app="catalog-service"} |= "error"
```

Requêtes HTTP POST réussies :
```
{namespace="collector"} |= "POST" |= "201"
```

Compter les erreurs par service sur 5 min (pour un panel graphique) :
```
sum by (app) (count_over_time({namespace="collector"} |= "error" [5m]))
```

---

#### 2. Explorer les métriques (Prometheus)

1. Dans **Explore**, changer la datasource pour **Prometheus**
2. Cliquer sur **Code** → coller une query → **Run query**

**Queries métriques à copier-coller (une seule à la fois, sans les titres) :**

Mémoire utilisée par pod (en Mo) :
```
container_memory_usage_bytes{namespace="collector"} / 1024 / 1024
```

CPU utilisé par pod (sur 5 min) :
```
rate(container_cpu_usage_seconds_total{namespace="collector"}[5m]) * 100
```

Nombre de restarts par pod :
```
kube_pod_container_status_restarts_total{namespace="collector"}
```

Pods actuellement Running :
```
kube_pod_status_phase{namespace="collector", phase="Running"}
```

Mémoire agrégée par pod :
```
sum by (pod) (container_memory_usage_bytes{namespace="collector"})
```

---

#### 3. Créer un dashboard personnalisé

1. Menu gauche → **Dashboards** → **New** → **New dashboard**
2. **Add visualization**
3. Choisir datasource **Loki** ou **Prometheus**
4. Coller une des queries ci-dessus
5. Changer le type de panel (Time series, Stat, Gauge, Logs...) selon les données
6. **Save dashboard** → donner un nom (ex: "Collector - Overview")

**Panels recommandés pour une soutenance :**

| Panel | Type | Query |
|---|---|---|
| Logs en direct | Logs | `{namespace="collector"}` |
| Erreurs par service | Bar chart | `sum by (app) (count_over_time({namespace="collector"} \|= "error" [5m]))` |
| Mémoire par pod | Time series | `container_memory_usage_bytes{namespace="collector"} / 1024 / 1024` |
| Restarts | Stat | `kube_pod_container_status_restarts_total{namespace="collector"}` |
| Pods Running | Stat | `kube_pod_status_phase{namespace="collector", phase="Running"}` |

---

### Installation (première fois)

```powershell
helm repo add grafana https://grafana.github.io/helm-charts
helm repo update
helm install monitoring grafana/loki-stack `
  --namespace monitoring --create-namespace `
  --values monitoring-values.yaml

# Vérifier que tout tourne
kubectl get pods -n monitoring -w
```

### Mise à jour de la config monitoring

```powershell
helm upgrade monitoring grafana/loki-stack `
  --namespace monitoring `
  --values monitoring-values.yaml
```

### Supprimer le monitoring

```powershell
helm uninstall monitoring -n monitoring
kubectl delete namespace monitoring
```

---

## Tester les APIs

```powershell
# Catalogue (HTTPS – ignorer le certificat auto-signé avec -k)
curl -k https://collector.local/api/catalog/items

# Auth
curl -k https://collector.local/api/auth/me

# Métriques Prometheus (catalog-service)
curl -k https://collector.local/metrics

# RabbitMQ management UI (ouvre le navigateur)
minikube service rabbitmq -n collector
```

## TLS – Importer la CA dans Windows (optionnel, évite l'avertissement navigateur)

```powershell
# Extraire le certificat CA généré par cert-manager
kubectl get secret collector-ca-secret -n cert-manager -o jsonpath='{.data.tls\.crt}' | `
  [System.Text.Encoding]::ASCII.GetString([System.Convert]::FromBase64String($_)) | `
  Out-File -FilePath collector-ca.crt -Encoding ascii

# Importer dans le magasin de certificats Windows (admin)
Import-Certificate -FilePath collector-ca.crt -CertStoreLocation Cert:\LocalMachine\Root
```

Après import, `https://collector.local` s'affiche sans avertissement dans Chrome/Edge/Firefox.

## Vérifier le certificat TLS

```powershell
# État du certificat (Ready=True signifie que TLS fonctionne)
kubectl get certificate -n collector

# Détails (dates d'expiration, renouvellement...)
kubectl describe certificate collector-tls -n collector

# Tester le handshake TLS depuis PowerShell
$req = [System.Net.HttpWebRequest]::Create("https://collector.local/api/catalog/items")
$req.ServerCertificateValidationCallback = { $true }  # ignorer le cert auto-signé
$resp = $req.GetResponse()
Write-Host "TLS OK – status:" $resp.StatusCode
```
