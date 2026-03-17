#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy-minikube.sh – Déploiement complet Collector.shop sur Minikube
# Compatible : Git Bash (Windows), WSL, Linux/macOS
#
# Usage :
#   ./deploy-minikube.sh                  # Déploiement complet
#   ./deploy-minikube.sh --skip-build     # Sans rebuild des images
#   ./deploy-minikube.sh --skip-monitoring # Sans Helm monitoring
#   ./deploy-minikube.sh --skip-hosts     # Sans modification /etc/hosts
#   ./deploy-minikube.sh --reset          # Reset namespace collector avant deploy
#   ./deploy-minikube.sh --skip-build --skip-monitoring  # Combinaison
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# ─── Couleurs ─────────────────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; MAGENTA='\033[0;35m'; WHITE='\033[1;37m'; NC='\033[0m'

step()   { echo -e "\n${CYAN}▶  $1${NC}"; }
ok()     { echo -e "  ${GREEN}✓ $1${NC}"; }
warn()   { echo -e "  ${YELLOW}⚠ $1${NC}"; }
fail()   { echo -e "  ${RED}✗ $1${NC}"; exit 1; }
banner() { echo -e "\n${MAGENTA}══════════════════════════════════════════${NC}"
           echo -e "${MAGENTA}  $1${NC}"
           echo -e "${MAGENTA}══════════════════════════════════════════${NC}"; }

# ─── Parsing des arguments ────────────────────────────────────────────────────
SKIP_BUILD=false
SKIP_MONITORING=false
SKIP_HOSTS=false
RESET=false

for arg in "$@"; do
  case $arg in
    --skip-build)       SKIP_BUILD=true ;;
    --skip-monitoring)  SKIP_MONITORING=true ;;
    --skip-hosts)       SKIP_HOSTS=true ;;
    --reset)            RESET=true ;;
    --help|-h)
      echo "Usage: $0 [--skip-build] [--skip-monitoring] [--skip-hosts] [--reset]"
      exit 0 ;;
    *)
      warn "Argument inconnu : $arg (ignoré)" ;;
  esac
done

# ─── Répertoire racine ────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

CERT_MANAGER_VERSION="v1.15.3"

banner "Collector.shop – Déploiement Minikube"
echo "  Répertoire : $SCRIPT_DIR"
echo "  Options    : SkipBuild=$SKIP_BUILD  SkipMonitoring=$SKIP_MONITORING  Reset=$RESET"

# ══════════════════════════════════════════════════════════════════════════════
# 0. Prérequis
# ══════════════════════════════════════════════════════════════════════════════
step "Vérification des prérequis"

assert_cmd() {
  local cmd="$1" hint="$2"
  if ! command -v "$cmd" &>/dev/null; then
    fail "$cmd introuvable. $hint"
  fi
  ok "$cmd disponible"
}

assert_cmd minikube  "https://minikube.sigs.k8s.io/docs/start/"
assert_cmd kubectl   "https://kubernetes.io/docs/tasks/tools/"
assert_cmd docker    "https://docs.docker.com/get-docker/"
if [[ "$SKIP_MONITORING" == "false" ]]; then
  assert_cmd helm "https://helm.sh/docs/intro/install/"
fi

# ══════════════════════════════════════════════════════════════════════════════
# 1. Minikube
# ══════════════════════════════════════════════════════════════════════════════
step "Minikube – démarrage et addons"

MINIKUBE_STATUS=$(minikube status --format='{{.Host}}' 2>/dev/null || echo "Stopped")
if [[ "$MINIKUBE_STATUS" != "Running" ]]; then
  echo "  Démarrage Minikube (cpus=4, memory=6144)..."
  minikube start --cpus=4 --memory=6144 --driver=docker
  ok "Minikube démarré"
else
  ok "Minikube déjà Running"
fi

for addon in ingress metrics-server; do
  ADDON_STATUS=$(minikube addons list -o json 2>/dev/null \
    | python3 -c "import sys,json; addons=json.load(sys.stdin); \
      print(next((a['Status'] for a in addons if a.get('Name')=='$addon'), 'disabled'))" \
    2>/dev/null || echo "unknown")
  if [[ "$ADDON_STATUS" != "enabled" ]]; then
    echo "  Activation addon $addon..."
    minikube addons enable "$addon"
  fi
  ok "Addon $addon activé"
done

MINIKUBE_IP=$(minikube ip)
ok "Minikube IP : $MINIKUBE_IP"

# ══════════════════════════════════════════════════════════════════════════════
# 2. Fichier hosts
# ══════════════════════════════════════════════════════════════════════════════
step "Fichier hosts – collector.local → 127.0.0.1"

if [[ "$SKIP_HOSTS" == "false" ]]; then
  # Détecter le fichier hosts selon l'OS
  if [[ "$(uname -s)" == MINGW* ]] || [[ "$(uname -s)" == MSYS* ]]; then
    HOSTS_FILE="/c/Windows/System32/drivers/etc/hosts"
  elif [[ "$(uname -s)" == "Darwin" ]]; then
    HOSTS_FILE="/etc/hosts"
  else
    HOSTS_FILE="/etc/hosts"
  fi

  if grep -q "collector\.local" "$HOSTS_FILE" 2>/dev/null; then
    ok "collector.local déjà présent dans $HOSTS_FILE"
  else
    if [[ -w "$HOSTS_FILE" ]] || [[ "$EUID" -eq 0 ]]; then
      echo "127.0.0.1   collector.local" >> "$HOSTS_FILE"
      ok "collector.local ajouté dans $HOSTS_FILE"
    else
      warn "Droits insuffisants pour modifier $HOSTS_FILE"
      warn "Ajoutez manuellement : 127.0.0.1   collector.local"
      warn "Ou relancez avec sudo (Linux/macOS) / en admin (Windows)"
    fi
  fi
else
  warn "SkipHosts activé – fichier hosts non modifié"
fi

# ══════════════════════════════════════════════════════════════════════════════
# 3. cert-manager
# ══════════════════════════════════════════════════════════════════════════════
step "cert-manager – installation / vérification ($CERT_MANAGER_VERSION)"

if kubectl get deployment cert-manager -n cert-manager &>/dev/null; then
  ok "cert-manager déjà installé"
else
  echo "  Installation cert-manager $CERT_MANAGER_VERSION..."
  kubectl apply -f \
    "https://github.com/cert-manager/cert-manager/releases/download/${CERT_MANAGER_VERSION}/cert-manager.yaml"

  echo "  Attente démarrage cert-manager (max 120s)..."
  kubectl wait --namespace cert-manager \
    --for=condition=Ready pod \
    --selector=app.kubernetes.io/instance=cert-manager \
    --timeout=120s
  ok "cert-manager prêt"
fi

echo "  Attente stabilisation webhook cert-manager (5s)..."
sleep 5
ok "cert-manager webhook disponible"

# ══════════════════════════════════════════════════════════════════════════════
# 4. Reset optionnel
# ══════════════════════════════════════════════════════════════════════════════
if [[ "$RESET" == "true" ]]; then
  step "Reset – suppression namespace collector"
  if kubectl get namespace collector &>/dev/null; then
    kubectl delete namespace collector --grace-period=30
    echo -n "  Attente suppression..."
    while kubectl get namespace collector &>/dev/null; do
      sleep 3; echo -n "."
    done
    echo " supprimé ✓"
  else
    ok "Namespace collector inexistant – rien à supprimer"
  fi
fi

# ══════════════════════════════════════════════════════════════════════════════
# 5. Build des images Docker dans Minikube
# ══════════════════════════════════════════════════════════════════════════════
step "Build des images Docker (daemon Minikube)"

if [[ "$SKIP_BUILD" == "false" ]]; then
  eval "$(minikube docker-env)"

  SERVICES=("auth-service" "catalog-service" "orders-service" "notifications-service")
  for svc in "${SERVICES[@]}"; do
    echo "  Build collector/${svc}:latest ..."
    docker build -t "collector/${svc}:latest" "./${svc}"
    ok "collector/${svc}:latest buildé"
  done

  eval "$(minikube docker-env -u)"
  ok "docker-env restauré (daemon local)"
else
  warn "SkipBuild activé – images non reconstruites"
fi

# ══════════════════════════════════════════════════════════════════════════════
# 6. Déploiement K8s
# ══════════════════════════════════════════════════════════════════════════════
step "Déploiement des manifests Kubernetes"

wait_pods() {
  local ns="$1" selector="$2" timeout="${3:-180}"
  echo -n "    Attente pods ($selector) dans $ns..."
  local deadline=$(( $(date +%s) + timeout ))
  while [[ $(date +%s) -lt $deadline ]]; do
    local count
    count=$(kubectl get pods -n "$ns" -l "$selector" \
      --field-selector=status.phase=Running --no-headers 2>/dev/null | wc -l)
    local not_ready
    not_ready=$(kubectl get pods -n "$ns" -l "$selector" \
      --field-selector=status.phase!=Running --no-headers 2>/dev/null | grep -c . || true)
    if [[ "$count" -gt 0 && "$not_ready" -eq 0 ]]; then
      echo -e " ${GREEN}prêts ✓${NC}"
      return
    fi
    echo -n "."
    sleep 5
  done
  echo -e " ${YELLOW}TIMEOUT${NC}"
  kubectl get pods -n "$ns" -l "$selector" || true
  warn "Certains pods ne sont pas encore Ready — continuer quand même."
}

MANIFESTS=(
  "k8s/00-namespace.yaml"
  "k8s/01-secrets.yaml"
  "k8s/02-postgres.yaml"
  "k8s/03-rabbitmq.yaml"
  "k8s/04-auth-service.yaml"
  "k8s/05-catalog-service.yaml"
  "k8s/06-orders-service.yaml"
  "k8s/07-notifications-service.yaml"
)

for manifest in "${MANIFESTS[@]}"; do
  echo "  kubectl apply -f $manifest"
  kubectl apply -f "$manifest"
done
ok "Manifests infra + services appliqués"

step "Attente de l'infrastructure (Postgres + RabbitMQ)"
wait_pods "collector" "app=postgres"  120
wait_pods "collector" "app=rabbitmq"  120

step "Application des ressources cert-manager (ClusterIssuer + Certificate)"
kubectl apply -f "k8s/09-cert-manager-issuer.yaml"
ok "ClusterIssuer + Certificate appliqués"

echo -n "  Attente émission certificat TLS collector.local (max 90s)..."
DEADLINE=$(( $(date +%s) + 90 ))
CERT_READY=false
while [[ $(date +%s) -lt $DEADLINE ]]; do
  STATUS=$(kubectl get certificate collector-tls -n collector \
    -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null || echo "")
  if [[ "$STATUS" == "True" ]]; then
    CERT_READY=true
    echo -e " ${GREEN}émis ✓${NC}"
    break
  fi
  echo -n "."
  sleep 5
done
if [[ "$CERT_READY" == "false" ]]; then
  echo -e " ${YELLOW}non émis dans les délais${NC}"
  warn "Vérifier avec : kubectl get certificate -n collector"
fi

kubectl apply -f "k8s/08-ingress.yaml"
ok "Ingress HTTPS appliqué"

# ══════════════════════════════════════════════════════════════════════════════
# 7. Attente des microservices
# ══════════════════════════════════════════════════════════════════════════════
step "Attente des microservices"
wait_pods "collector" "app=auth-service"          180
wait_pods "collector" "app=catalog-service"       180
wait_pods "collector" "app=orders-service"        180
wait_pods "collector" "app=notifications-service" 180

# ══════════════════════════════════════════════════════════════════════════════
# 8. Monitoring (optionnel)
# ══════════════════════════════════════════════════════════════════════════════
if [[ "$SKIP_MONITORING" == "false" ]]; then
  step "Stack monitoring – Loki + Promtail + Grafana + Prometheus (Helm)"

  helm repo add grafana https://grafana.github.io/helm-charts 2>/dev/null || true
  helm repo update 2>/dev/null

  if helm list -n monitoring --short 2>/dev/null | grep -q "^monitoring$"; then
    echo "  Mise à jour de la stack monitoring..."
    helm upgrade monitoring grafana/loki-stack \
      --namespace monitoring \
      --values monitoring-values.yaml
  else
    echo "  Installation de la stack monitoring..."
    helm install monitoring grafana/loki-stack \
      --namespace monitoring --create-namespace \
      --values monitoring-values.yaml
  fi
  ok "Stack monitoring déployée (namespace : monitoring)"
else
  warn "SkipMonitoring activé – stack Helm non installée"
fi

# ══════════════════════════════════════════════════════════════════════════════
# 9. Vérification finale
# ══════════════════════════════════════════════════════════════════════════════
banner "État final du déploiement"

echo -e "\n${CYAN}[ Pods namespace collector ]${NC}"
kubectl get pods -n collector

echo -e "\n${CYAN}[ Certificat TLS ]${NC}"
kubectl get certificate -n collector

echo -e "\n${CYAN}[ Ingress ]${NC}"
kubectl get ingress -n collector

# Test HTTPS rapide (curl)
echo -e "\n${CYAN}[ Test HTTPS ]${NC}"
if curl -sk --max-time 5 "https://collector.local/api/catalog/items" -o /dev/null -w "HTTP %{http_code}" 2>/dev/null; then
  echo ""
  ok "HTTPS https://collector.local/api/catalog/items accessible"
else
  warn "Test HTTPS échoué – assurez-vous que 'minikube tunnel' tourne (terminal admin)"
fi

# ══════════════════════════════════════════════════════════════════════════════
# 10. Résumé URLs
# ══════════════════════════════════════════════════════════════════════════════
banner "URLs de l'application"

echo ""
echo -e "${WHITE}  HTTPS (toutes les APIs)${NC}"
echo -e "  ${GREEN}https://collector.local/api/catalog/items${NC}"
echo -e "  ${GREEN}https://collector.local/api/auth/login${NC}"
echo -e "  ${GREEN}https://collector.local/api/orders/me${NC}       (JWT requis)"
echo -e "  ${GREEN}https://collector.local/api/notifications${NC}"
echo ""
echo -e "${WHITE}  Métriques Prometheus${NC}"
echo -e "  ${GREEN}https://collector.local/metrics${NC}             (catalog-service)"
echo ""
echo -e "${WHITE}  Swagger${NC}"
echo -e "  ${GREEN}https://collector.local/api/catalog/docs${NC}"
echo -e "  ${GREEN}https://collector.local/api/auth/docs${NC}"
echo ""
echo -e "${WHITE}  RabbitMQ Management${NC}"
echo -e "  ${GREEN}http://${MINIKUBE_IP}:31672${NC}  (user: guest / guest)"
echo ""
echo -e "${YELLOW}  IMPORTANT : tunnel Ingress (terminal ADMIN) :${NC}"
echo -e "  ${YELLOW}minikube tunnel${NC}"
echo ""
echo -e "${WHITE}  Frontend (hors cluster) :${NC}"
echo -e "  ${GREEN}cd frontend && npm run dev  →  http://localhost:5173${NC}"
echo ""
if [[ "$SKIP_MONITORING" == "false" ]]; then
  echo -e "${WHITE}  Grafana :${NC}"
  echo -e "  ${GREEN}minikube service monitoring-grafana -n monitoring${NC}"
  echo -e "  ${GREEN}login : admin / Grafana2024!${NC}"
  echo ""
fi
echo -e "${WHITE}  Commandes utiles :${NC}"
echo "    kubectl get pods -n collector -w"
echo "    kubectl logs -n collector -l app=catalog-service -f"
echo "    kubectl top pods -n collector"
echo "    kubectl get certificate -n collector"
echo ""
ok "Déploiement terminé !"
