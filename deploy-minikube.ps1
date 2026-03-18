#Requires -Version 5.1
<#
.SYNOPSIS
    Deploiement quotidien de Collector.shop sur Minikube.

.DESCRIPTION
    Usage QUOTIDIEN (build + deploy + tunnel + frontend) :
        .\deploy-minikube.ps1

    Premiere installation (hosts + cert-manager + addons) :
        .\deploy-minikube.ps1 -Setup

    Options :
        -SkipBuild        Ne pas rebuilder les images (code inchange)
        -SkipMonitoring   Sans stack Helm Grafana/Loki/Prometheus
        -SkipTunnel       Ne pas ouvrir minikube tunnel ni le frontend
        -Reset            Supprimer le namespace collector et repartir de zero
        -Setup            Etapes premiere installation :
                            hosts file, cert-manager, addons ingress+metrics-server

.EXAMPLE
    .\deploy-minikube.ps1
    .\deploy-minikube.ps1 -Setup
    .\deploy-minikube.ps1 -SkipBuild
    .\deploy-minikube.ps1 -SkipBuild -SkipMonitoring
    .\deploy-minikube.ps1 -Reset
#>
param(
    [switch]$SkipBuild,
    [switch]$SkipMonitoring,
    [switch]$SkipTunnel,
    [switch]$Reset,
    [switch]$Setup,
    [switch]$NoCacheBuild
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"   # Stop masquait les erreurs minikube status silencieusement

# ---- Helpers -----------------------------------------------------------------
function Write-Step    { param($msg) Write-Host "`n>> $msg" -ForegroundColor Cyan }
function Write-OK      { param($msg) Write-Host "  [OK]  $msg" -ForegroundColor Green }
function Write-Warn    { param($msg) Write-Host "  [!!]  $msg" -ForegroundColor Yellow }
function Write-Fail    { param($msg) Write-Host "  [KO]  $msg" -ForegroundColor Red; exit 1 }
function Write-Doing   { param($msg) Write-Host "  ...   $msg" -ForegroundColor DarkYellow }
function Write-Section { param($msg) Write-Host "  --- $msg ---" -ForegroundColor DarkCyan }
function Write-Banner  {
    param($msg)
    Write-Host ""
    Write-Host "==========================================" -ForegroundColor Magenta
    Write-Host "  $msg" -ForegroundColor Magenta
    Write-Host "==========================================" -ForegroundColor Magenta
}

function Assert-Command {
    param([string]$Name, [string]$Hint = "")
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        Write-Fail "$Name introuvable. $Hint"
    }
    Write-OK "$Name disponible"
}

function Ensure-KubeApiHealthy {
    param([int]$TimeoutSec = 90)
    Write-Doing "Verification sante API Kubernetes ..."
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        $ready = kubectl get --raw="/readyz" 2>&1
        if ($LASTEXITCODE -eq 0 -and $ready -match "ok") {
            Write-OK "API Kubernetes repond correctement"
            return $true
        }
        Start-Sleep -Seconds 4
    }
    Write-Warn "API Kubernetes reste instable apres ${TimeoutSec}s"
    return $false
}

function Wait-Pods {
    param(
        [string]$Namespace,
        [string]$Selector,
        [int]$TimeoutSec = 180,
        [switch]$FailOnTimeout
    )
    Write-Host "    Pods ($Selector)..." -NoNewline

    # Attendre qu'au moins un pod existe
    $deadline = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $deadline) {
        $exists = kubectl get pods -n $Namespace -l $Selector --no-headers 2>$null | Where-Object { $_ }
        if ($exists) { break }
        Start-Sleep -Seconds 3
    }

    # Attendre condition=Ready avec retries courts pour tolerer
    # les micro-coupures API (TLS handshake timeout / http2 client connection lost).
    $overallDeadline = (Get-Date).AddSeconds($TimeoutSec)
    $lastResult = ""
    while ((Get-Date) -lt $overallDeadline) {
        $remaining = [int](($overallDeadline - (Get-Date)).TotalSeconds)
        if ($remaining -le 0) { break }

        $step = [Math]::Min(25, $remaining)
        $result = kubectl wait --namespace $Namespace `
            --for=condition=Ready pod `
            --selector=$Selector `
            --timeout="${step}s" 2>&1
        $lastResult = $result

        if ($LASTEXITCODE -eq 0) {
            Write-Host " OK" -ForegroundColor Green
            return
        }

        if ($result -match "TLS handshake timeout|Unable to connect to the server|http2: client connection lost|i/o timeout") {
            Write-Host "~" -NoNewline
            [void](Ensure-KubeApiHealthy -TimeoutSec 60)
            continue
        }

        if ($result -match "timed out waiting for the condition") {
            Write-Host "." -NoNewline
            continue
        }

        Write-Host "." -NoNewline
    }

    Write-Host " TIMEOUT" -ForegroundColor Yellow
    if ($FailOnTimeout) {
        Write-Warn "Pods pas tous Ready apres ${TimeoutSec}s -- arret du script."
    } else {
        Write-Warn "Pods pas tous Ready apres ${TimeoutSec}s -- on continue."
    }
    Write-Warn "  $lastResult"
    Write-Warn "Diagnostic rapide:"
    kubectl get pods -n $Namespace -l $Selector -o wide
    Write-Host ""
    kubectl describe pods -n $Namespace -l $Selector 2>$null | Select-Object -First 80
    if ($FailOnTimeout) {
        Write-Fail "Timeout critique: pods non Ready pour '$Selector' dans '$Namespace'."
    }
}

function Open-NewTerminal {
    param([string]$Title, [string]$Cmd, [switch]$Admin)

    # Ecriture dans un fichier .ps1 temporaire pour eviter tout probleme d'echappement
    $tmpFile = Join-Path $env:TEMP ("collector_" + [System.IO.Path]::GetRandomFileName() + ".ps1")
    Set-Content -Path $tmpFile -Value $Cmd -Encoding UTF8

    $psExe = (Get-Command "pwsh.exe"        -ErrorAction SilentlyContinue)?.Source
    if (-not $psExe) {
        $psExe = (Get-Command "powershell.exe" -ErrorAction SilentlyContinue)?.Source
    }
    if (-not $psExe) { $psExe = "powershell.exe" }

    # Chemins longs sans tilde (8.3) pour eviter que wt.exe ne les rejette
    $tmpFileFull = (New-Object System.IO.FileInfo($tmpFile)).FullName
    $psExeFull   = (New-Object System.IO.FileInfo($psExe)).FullName

    $wt = Get-Command "wt.exe" -ErrorAction SilentlyContinue

    if ($Admin) {
        Start-Process $psExeFull -ArgumentList "-NoExit -File `"$tmpFileFull`"" -Verb RunAs
    } elseif ($wt) {
        # Passer une seule chaine pour eviter que wt.exe ne decoupe les espaces du titre
        $wtArgs = "new-tab --title `"$Title`" -- `"$psExeFull`" -NoExit -File `"$tmpFileFull`""
        Start-Process wt.exe -ArgumentList $wtArgs
    } else {
        Start-Process $psExeFull -ArgumentList "-NoExit -File `"$tmpFileFull`""
    }
}

# ---- Repertoire racine -------------------------------------------------------
$ProjectRoot = $PSScriptRoot
Set-Location $ProjectRoot

Write-Banner "Collector.shop -- Deploiement Minikube"
Write-Host "  Repertoire : $ProjectRoot"
Write-Host "  Mode       : $(if ($Setup) { 'SETUP (premiere installation)' } else { 'QUOTIDIEN' })"
Write-Host "  Options    : SkipBuild=$SkipBuild  SkipMonitoring=$SkipMonitoring  SkipTunnel=$SkipTunnel  Reset=$Reset  NoCacheBuild=$NoCacheBuild"

# ==============================================================================
# 0. Prerequis
# ==============================================================================
Write-Step "Verification des prerequis"
Assert-Command "minikube" "https://minikube.sigs.k8s.io/docs/start/"
Assert-Command "kubectl"  "https://kubernetes.io/docs/tasks/tools/"
Assert-Command "docker"   "https://docs.docker.com/get-docker/"
Assert-Command "node"     "https://nodejs.org/"
if (-not $SkipMonitoring) {
    Assert-Command "helm" "winget install Helm.Helm"
}

# ==============================================================================
# 1. Minikube -- demarrage (necessaire apres chaque arret)
# ==============================================================================
Write-Step "Minikube"

# Avec le driver Docker, le moyen le plus rapide et fiable de savoir si minikube
# tourne est d'inspecter le container Docker directement (instantane, pas de reseau K8s).
Write-Doing "Verification de l'etat du cluster Minikube..."
$containerStatus = (docker container inspect minikube --format "{{.State.Status}}" 2>$null)
$minikubeRunning  = ($containerStatus -eq "running")

if ($minikubeRunning) {
    Write-OK "Cluster Minikube Running (container Docker 'minikube' actif)"
} else {
    if ($containerStatus -eq "exited" -or $containerStatus -eq "paused") {
        # Profil existant : relancer SANS --cpus/--memory (flags ignores + peuvent freezer le pull)
        Write-Doing "Container arrete -- redemarrage du profil existant..."
        Write-Host "  (sortie minikube en direct ci-dessous)"
        minikube start
    } else {
        # Aucun profil : creation initiale avec ressources
        Write-Doing "Aucun profil -- creation Minikube (cpus=4, memory=6144, driver=docker)..."
        Write-Host "  (peut prendre 2-5 min lors du premier lancement)"
        minikube start --cpus=4 --memory=6144 --driver=docker
    }
    if ($LASTEXITCODE -ne 0) { Write-Fail "Echec demarrage Minikube (code $LASTEXITCODE)" }
    Write-OK "Minikube demarre"
}

Write-Doing "Recuperation de l'IP Minikube..."
$MINIKUBE_IP = (docker container inspect minikube --format "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}" 2>$null)
if (-not $MINIKUBE_IP) { $MINIKUBE_IP = "192.168.49.2" }
Write-OK "IP : $MINIKUBE_IP"

# Le container peut etre Running sans que l'API server K8s soit pret (delai ~20-60s apres demarrage).
# On utilise "kubectl api-resources" qui teste le schema OpenAPI (plus fiable que cluster-info).
Write-Doing "Attente API server Kubernetes ..."
Write-Host "  " -NoNewline
$apiReady = $false
$apiDeadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $apiDeadline) {
    $apiJob = Start-Job -ScriptBlock { kubectl api-resources --verbs=list 2>&1 }
    if (Wait-Job $apiJob -Timeout 15) {
        $apiOut = (Receive-Job $apiJob) -join ""
        if ($apiOut -match "pods|namespaces") { $apiReady = $true }
    }
    Remove-Job $apiJob -Force -ErrorAction SilentlyContinue
    if ($apiReady) { Write-Host " OK" -ForegroundColor Green; break }
    Write-Host "." -NoNewline
    Start-Sleep -Seconds 6
}
if (-not $apiReady) {
    Write-Host ""
    Write-Warn "API server pas encore pret apres 180s -- on continue quand meme"
} else {
    Write-OK "API server Kubernetes pret"
    Start-Sleep -Seconds 5  # marge supplementaire pour l'initialisation complete
}

# Petit garde-fou: si l'API est revenue mais encore fragile apres restart WSL/Docker,
# on force une verification stable avant d'enchainer les etapes lourdes.
if (-not (Ensure-KubeApiHealthy -TimeoutSec 60)) {
    Write-Warn "L'API K8s est instable. Vous pouvez relancer: minikube stop ; minikube start"
}

# ==============================================================================
# 2. SETUP UNIQUEMENT -- Addons / hosts / cert-manager
#    Ces etapes sont persistantes dans le cluster -> seulement au 1er lancement
# ==============================================================================
if ($Setup) {
    Write-Step "SETUP -- Activation des addons Minikube"
    foreach ($addon in @("ingress", "metrics-server")) {
        $addonStatus = minikube addons list --output=table 2>$null | Select-String $addon
        if ($addonStatus -notmatch "enabled") {
            minikube addons enable $addon
            Write-OK "Addon $addon active"
        } else {
            Write-OK "Addon $addon deja actif"
        }
    }

    Write-Step "SETUP -- Fichier hosts (collector.local -> 127.0.0.1)"
    $hostsPath    = "C:\Windows\System32\drivers\etc\hosts"
    $hostsContent = Get-Content $hostsPath -Raw -ErrorAction SilentlyContinue
    if ($hostsContent -match "collector\.local") {
        Write-OK "collector.local deja present dans le fichier hosts"
    } else {
        $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
            [Security.Principal.WindowsBuiltInRole]::Administrator)
        if ($isAdmin) {
            Add-Content -Path $hostsPath -Value "`n127.0.0.1   collector.local"
            Write-OK "collector.local ajoute dans $hostsPath"
        } else {
            Write-Warn "Droits admin requis. Relancez en admin ou ajoutez manuellement :"
            Write-Warn "  127.0.0.1   collector.local  dans $hostsPath"
        }
    }

    Write-Step "SETUP -- cert-manager v1.15.3"
    $cmExists = kubectl get deployment cert-manager -n cert-manager --no-headers 2>$null
    if ($cmExists) {
        Write-OK "cert-manager deja installe"
    } else {
        Write-Host "  Installation en cours..."
        kubectl apply -f "https://github.com/cert-manager/cert-manager/releases/download/v1.15.3/cert-manager.yaml"
        Write-Host "  Attente demarrage (max 120s)..."
        kubectl wait --namespace cert-manager `
            --for=condition=Ready pod `
            --selector=app.kubernetes.io/instance=cert-manager `
            --timeout=120s
        Write-OK "cert-manager installe et pret"
        Start-Sleep -Seconds 5
    }
}

# Verification rapide cert-manager via kubectl (le cluster est deja confirme Running)
Write-Doing "Verification cert-manager..."
$cmJob = Start-Job -ScriptBlock { kubectl get pods -n cert-manager -l app.kubernetes.io/instance=cert-manager "--field-selector=status.phase=Running" --no-headers 2>&1 }
$cmRunning = $false
if (Wait-Job $cmJob -Timeout 15) {
    $cmOut = (Receive-Job $cmJob) -join ""
    $cmRunning = ($cmOut -notmatch "No resources" -and $cmOut.Trim() -ne "")
}
Remove-Job $cmJob -Force -ErrorAction SilentlyContinue

if ($cmRunning) {
    Write-OK "cert-manager Running"
} else {
    Write-Warn "cert-manager non detecte. Relancez avec -Setup si c'est le premier lancement."
}

# ==============================================================================
# 3. Reset optionnel
# ==============================================================================
if ($Reset) {
    Write-Step "Reset -- vidage BDD + suppression namespace collector"
    $nsExists = kubectl get namespace collector --no-headers 2>$null
    if ($nsExists) {
        Write-Doing "Sauvegarde PostgreSQL (pg_dump) avant suppression..."
        $backupDir = Join-Path $ProjectRoot ("db-backups\reset_" + (Get-Date -Format "yyyyMMdd_HHmmss"))
        try {
            $podName = kubectl get pods -n collector -l app=postgres --no-headers -o jsonpath='{.items[0].metadata.name}' 2>$null
            if (-not $podName) { throw "Pod postgres introuvable" }

            $pgUserB64 = kubectl get secret postgres-secret -n collector -o jsonpath='{.data.POSTGRES_USER}' 2>$null
            $pgPassB64 = kubectl get secret postgres-secret -n collector -o jsonpath='{.data.POSTGRES_PASSWORD}' 2>$null
            if (-not $pgUserB64 -or -not $pgPassB64) { throw "Secret postgres-secret incomplet (POSTGRES_USER/PASSWORD)" }

            $pgUser = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($pgUserB64))
            $pgPass = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($pgPassB64))

            New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
            $dbs = @("auth_db", "catalog_db", "orders_db", "notifications_db")
            foreach ($db in $dbs) {
                $dumpFile = Join-Path $backupDir ($db + ".sql")
                Write-Host "  - pg_dump $db -> $dumpFile" -ForegroundColor DarkYellow
                & kubectl exec -n collector $podName -- env "PGPASSWORD=$pgPass" pg_dump -U $pgUser -d $db 2>&1 | Out-File -FilePath $dumpFile -Encoding utf8
            }
            Write-OK "Sauvegarde BDD terminée : $backupDir"
        } catch {
            Write-Warn "Backup BDD avant reset impossible (on continue reset). Détail: $($_.Exception.Message)"
        }

        kubectl delete namespace collector --grace-period=30
        Write-Host "  Attente suppression..." -NoNewline
        do {
            Start-Sleep -Seconds 3
            Write-Host "." -NoNewline
            $nsExists = kubectl get namespace collector --no-headers 2>$null
        } while ($nsExists)
        Write-Host " OK" -ForegroundColor Green
    } else {
        Write-OK "Namespace collector inexistant"
    }
}

# ==============================================================================
# 4. Build des images Docker (daemon Minikube)
# ==============================================================================
if (-not $SkipBuild) {
    Write-Step "Build des images Docker -> daemon Minikube"
    Write-Doing "Configuration docker-env vers le daemon Minikube..."
    & minikube docker-env --shell powershell | Invoke-Expression
    # Desactiver BuildKit : il detourne les builds vers Docker Desktop au lieu de Minikube
    $Env:DOCKER_BUILDKIT = "0"
    Write-OK "docker-env pointe vers Minikube (BuildKit desactive)"
    if (-not $NoCacheBuild) {
        Write-Warn "Build Docker avec cache actif. Utiliser -NoCacheBuild pour forcer un rebuild complet."
    }

    $buildServices = @(
        @{ Name = "auth-service";          Path = ".\auth-service" },
        @{ Name = "catalog-service";       Path = ".\catalog-service" },
        @{ Name = "orders-service";        Path = ".\orders-service" },
        @{ Name = "notifications-service"; Path = ".\notifications-service" },
        @{ Name = "frontend";              Path = ".\frontend" }
    )
    $idx = 0
    foreach ($svc in $buildServices) {
        $idx++
        Write-Doing "[$idx/$($buildServices.Count)] Build collector/$($svc.Name):latest ..."
        $buildArgs = @("build", "-t", "collector/$($svc.Name):latest")
        if ($NoCacheBuild) {
            $buildArgs += "--no-cache"
            $buildArgs += "--pull"
        }
        $buildArgs += $svc.Path
        docker @buildArgs
        if ($LASTEXITCODE -ne 0) { Write-Fail "Echec build $($svc.Name)" }
        Write-OK "[$idx/$($buildServices.Count)] collector/$($svc.Name):latest"
    }

    # Reset du docker-env sans passer par minikube docker-env -u
    # (ce dernier peut afficher des erreurs Remove-Item pour SSH_* suivant l'environnement)
    Remove-Item Env:\DOCKER_TLS_VERIFY       -ErrorAction SilentlyContinue
    Remove-Item Env:\DOCKER_HOST             -ErrorAction SilentlyContinue
    Remove-Item Env:\DOCKER_CERT_PATH        -ErrorAction SilentlyContinue
    Remove-Item Env:\MINIKUBE_ACTIVE_DOCKERD -ErrorAction SilentlyContinue
    Remove-Item Env:\DOCKER_BUILDKIT         -ErrorAction SilentlyContinue
    Remove-Item Env:\SSH_AUTH_SOCK           -ErrorAction SilentlyContinue
    Remove-Item Env:\SSH_AGENT_PID           -ErrorAction SilentlyContinue
    Write-OK "docker-env restaure (daemon local)"

    # Apres des builds lourds (surtout NoCacheBuild), la VM Minikube est stressee.
    # On attend que l'API K8s soit de nouveau stable avant de continuer.
    Write-Doing "Cooldown post-build (15s) puis verification API..."
    Start-Sleep -Seconds 15
    if (-not (Ensure-KubeApiHealthy -TimeoutSec 120)) {
        Write-Warn "API toujours instable. Tentative minikube stop/start..."
        minikube stop
        Start-Sleep -Seconds 5
        minikube start
        Start-Sleep -Seconds 10
        if (-not (Ensure-KubeApiHealthy -TimeoutSec 120)) {
            Write-Fail "API K8s inaccessible meme apres restart Minikube."
        }
    }
} else {
    Write-Warn "SkipBuild -- images non reconstruites"
}

# ==============================================================================
# 5. Deploiement K8s
# ==============================================================================
Write-Step "Deploiement des manifests Kubernetes"

# Secrets K8s locaux (gitignored — ne jamais commiter)
# Créer k8s/01-secrets.local.yaml avec les vraies valeurs (voir .env.example pour les variables)
if (-not (Test-Path "k8s\01-secrets.local.yaml")) {
    Write-Fail "k8s\01-secrets.local.yaml introuvable. Créez ce fichier avec vos credentials (voir .env.example)."
}
Write-OK "Secrets locaux trouvés : k8s\01-secrets.local.yaml"
$secretsFile = "k8s\01-secrets.local.yaml"

$k8sManifests = @(
    "k8s\00-namespace.yaml",
    $secretsFile,
    "k8s\02-postgres.yaml",
    "k8s\03-rabbitmq.yaml",
    "k8s\04-auth-service.yaml",
    "k8s\05-catalog-service.yaml",
    "k8s\06-orders-service.yaml",
    "k8s\07-notifications-service.yaml",
    "k8s\10-frontend.yaml"
)
$kidx = 0
foreach ($m in $k8sManifests) {
    $kidx++
    Write-Doing "[$kidx/$($k8sManifests.Count)] kubectl apply $m"
    kubectl apply -f $m 2>&1 | Tee-Object -Variable applyOut | Out-Null
    if ($LASTEXITCODE -ne 0) {
        # Fallback : EOF sur l'OpenAPI = API server pas tout a fait pret, on desactive la validation
        if ($applyOut -match "EOF|openapi") {
            Write-Warn "Retente sans validation OpenAPI (API server initialisation)..."
            kubectl apply -f $m --validate=false
            if ($LASTEXITCODE -ne 0) { Write-Fail "Echec apply $m" }
        } else {
            Write-Fail "Echec apply $m"
        }
    }
    Write-OK "[$kidx/$($k8sManifests.Count)] $m"
}
Write-OK "Manifests services appliques"

Write-Section "Attente infrastructure (Postgres + RabbitMQ)"
Wait-Pods -Namespace "collector" -Selector "app=postgres"  -TimeoutSec 180 -FailOnTimeout
Wait-Pods -Namespace "collector" -Selector "app=rabbitmq"  -TimeoutSec 180 -FailOnTimeout

Write-Section "TLS -- ClusterIssuer + Certificate"
Write-Doing "Application ClusterIssuer + Certificate TLS..."
kubectl apply -f "k8s\09-cert-manager-issuer.yaml" --validate=false 2>&1 | Tee-Object -Variable certOut | Out-Null
if ($LASTEXITCODE -ne 0) {
    if ($certOut -match "webhook.cert-manager.io|failed to call webhook|tls: internal error") {
        Write-Warn "Webhook cert-manager instable -- attente webhook puis nouvel essai..."
        kubectl wait --namespace cert-manager `
            --for=condition=ready pod `
            --selector=app.kubernetes.io/component=webhook `
            --timeout=90s 2>$null | Out-Null
        Start-Sleep -Seconds 3
        kubectl apply -f "k8s\09-cert-manager-issuer.yaml" --validate=false
        if ($LASTEXITCODE -ne 0) { Write-Fail "Echec apply cert-manager issuer/certificate" }
    } else {
        Write-Fail "Echec apply k8s\09-cert-manager-issuer.yaml : $certOut"
    }
}

# Activer les addons requis (idempotent : sans effet si deja actifs)
Write-Doing "Activation addons ingress + metrics-server..."
minikube addons enable ingress        2>&1 | Out-Null
minikube addons enable metrics-server 2>&1 | Out-Null
Write-OK "Addons ingress + metrics-server actifs"

# Attendre que le controller ingress-nginx soit pret
Write-Doing "Attente ingress-nginx controller (max 120s)..."
kubectl wait --namespace ingress-nginx `
    --for=condition=ready pod `
    --selector=app.kubernetes.io/component=controller `
    --timeout=120s 2>$null | Out-Null

# Le controller ingress-nginx est par defaut en NodePort dans Minikube.
# On le patche en LoadBalancer pour que minikube tunnel lui attribue 127.0.0.1,
# ce qui permet a collector.local (dans hosts) de fonctionner.
Write-Doing "Patch ingress-nginx-controller -> LoadBalancer (requis pour minikube tunnel)..."
kubectl patch svc ingress-nginx-controller -n ingress-nginx --type=merge --patch '{"spec":{"type":"LoadBalancer"}}' 2>$null | Out-Null
Write-OK "Service ingress-nginx passe en LoadBalancer"

# Supprimer proactivement le webhook admission ingress-nginx.
# Apres chaque restart Minikube, ses certificats internes sont regeneres et le webhook
# refuse les requetes avec "x509: certificate signed by unknown authority" ou "connection refused".
# Le controller le recree automatiquement au bout de quelques secondes.
Write-Doing "Suppression webhook ingress-nginx-admission (sera recree automatiquement)..."
kubectl delete ValidatingWebhookConfiguration ingress-nginx-admission 2>$null | Out-Null
Start-Sleep -Seconds 5

Write-Doing "Application Ingress HTTPS..."
kubectl apply -f "k8s\08-ingress.yaml" --validate=false
if ($LASTEXITCODE -ne 0) { Write-Fail "Echec apply ingress" }
Write-OK "Issuer + Ingress HTTPS appliques"

Write-Doing "Attente emission certificat TLS (max 90s, cert-manager signe collector.local)..."
Write-Host "  Certificat collector.local (max 90s)..." -NoNewline
$deadline  = (Get-Date).AddSeconds(90)
$certReady = $false
while ((Get-Date) -lt $deadline) {
    $s = kubectl get certificate collector-tls -n collector `
        -o 'jsonpath={.status.conditions[?(@.type=="Ready")].status}' 2>$null
    if ($s -eq "True") { $certReady = $true; Write-Host " OK" -ForegroundColor Green; break }
    Write-Host "." -NoNewline
    Start-Sleep -Seconds 5
}
if (-not $certReady) {
    Write-Host " (en cours)" -ForegroundColor Yellow
    Write-Warn "Verifier avec : kubectl get certificate -n collector"
}

Write-Section "Attente microservices (les pods peuvent redemarrer 1-2x le temps que Postgres/RMQ soient prets)"
Wait-Pods -Namespace "collector" -Selector "app=auth-service"          -TimeoutSec 240 -FailOnTimeout
Wait-Pods -Namespace "collector" -Selector "app=catalog-service"       -TimeoutSec 240 -FailOnTimeout
Wait-Pods -Namespace "collector" -Selector "app=orders-service"        -TimeoutSec 240 -FailOnTimeout
Wait-Pods -Namespace "collector" -Selector "app=notifications-service" -TimeoutSec 240 -FailOnTimeout

# ==============================================================================
# 6. Monitoring Helm (optionnel)
# ==============================================================================
if (-not $SkipMonitoring) {
    Write-Step "Stack monitoring (Loki + Grafana + Prometheus)"
    Write-Doing "Mise a jour repo Helm grafana..."
    helm repo add grafana https://grafana.github.io/helm-charts 2>$null
    helm repo update 2>$null

    $installed = helm list -n monitoring --short 2>$null | Where-Object { $_ -eq "monitoring" }

    if ($Reset -and $installed) {
        Write-Doing "Reset monitoring -- helm uninstall + reinstall propre..."
        helm uninstall monitoring -n monitoring --ignore-not-found 2>$null
        kubectl delete namespace monitoring --ignore-not-found 2>$null
        Start-Sleep -Seconds 5
        $installed = $null
    }

    if ($installed) {
        Write-Doing "Mise a jour stack monitoring (helm upgrade) -- "
        helm upgrade monitoring grafana/loki-stack --namespace monitoring --values monitoring-values.yaml
        Write-OK "Stack monitoring mise a jour"
    } else {
        Write-Doing "Installation stack monitoring (helm install) -- "
        helm install monitoring grafana/loki-stack --namespace monitoring --create-namespace --values monitoring-values.yaml
        Write-OK "Stack monitoring installee"
    }

    Write-Doing "Attente Grafana (deployment monitoring-grafana) ..."
    kubectl rollout status deployment/monitoring-grafana -n monitoring --timeout=240s 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-OK "Grafana Ready"
    } else {
        Write-Warn "Grafana pas encore Ready -- l'ouverture peut echouer temporairement."
    }
}

# ==============================================================================
# 7. Etat final du cluster
# ==============================================================================
Write-Banner "Etat du cluster"
Write-Host ""
kubectl get pods -n collector
Write-Host ""
kubectl get certificate -n collector 2>$null
Write-Host ""
kubectl get ingress -n collector

# ==============================================================================
# 8. Ouverture automatique : tunnel (admin) + frontend
# ==============================================================================
if (-not $SkipTunnel) {
    Write-Banner "Ouverture des terminaux"

    # Terminal 1 -- minikube tunnel (admin requis pour binder les ports)
    # Importe aussi la CA locale dans le store Windows -> https://collector.local devient "trusted"
    Write-Host "  [1] Terminal admin -> minikube tunnel + import CA ..." -ForegroundColor Yellow
    try {
        $tunnelCmd = @"
`$host.UI.RawUI.WindowTitle = 'minikube tunnel'
Write-Host '========================================' -ForegroundColor Yellow
Write-Host '  minikube tunnel -- garder ouvert !'   -ForegroundColor Yellow
Write-Host '========================================' -ForegroundColor Yellow

# Import de la CA Collector dans le store Windows (une seule fois suffit)
try {
    `$caB64  = kubectl get secret collector-ca-secret -n cert-manager -o jsonpath='{.data.tls\.crt}' 2>`$null
    if (`$caB64) {
        `$caFile = Join-Path `$env:TEMP 'collector-ca.crt'
        [IO.File]::WriteAllBytes(`$caFile, [Convert]::FromBase64String(`$caB64))
        `$existing = Get-ChildItem Cert:\CurrentUser\Root | Where-Object { `$_.Subject -like '*Collector Local CA*' }
        if (-not `$existing) {
            Import-Certificate -FilePath `$caFile -CertStoreLocation Cert:\CurrentUser\Root | Out-Null
            Write-Host '  [CA] Collector Local CA importee -> https://collector.local est TRUSTED' -ForegroundColor Green
        } else {
            Write-Host '  [CA] Collector Local CA deja presente dans le store Windows' -ForegroundColor DarkGreen
        }
        Remove-Item `$caFile -ErrorAction SilentlyContinue
    }
} catch {
    Write-Host "  [CA] Import CA echoue : `$(`$_.Exception.Message)" -ForegroundColor Yellow
}

minikube tunnel
"@
        Open-NewTerminal -Title "minikube tunnel" -Cmd $tunnelCmd -Admin
        Write-OK "Terminal minikube tunnel ouvert (admin) + import CA"
    } catch {
        Write-Warn "Impossible d'ouvrir le terminal admin : $($_.Exception.Message)"
        Write-Warn "Lancez manuellement (en admin) : minikube tunnel"
    }

    Start-Sleep -Seconds 3

    # Ouverture du navigateur sur https://collector.local/ (frontend servi par K8s nginx)
    Write-Host "  [2] Ouverture navigateur -> https://collector.local/ ..." -ForegroundColor Cyan
    try {
        Start-Process "https://collector.local/"
        Write-OK "Navigateur ouvert sur https://collector.local/"
    } catch {
        Write-Warn "Impossible d'ouvrir le navigateur : $($_.Exception.Message)"
        Write-Warn "Ouvrir manuellement : https://collector.local/"
    }

    Start-Sleep -Seconds 2

    # Terminal 3 -- Grafana (si monitoring actif)
    if (-not $SkipMonitoring) {
        Write-Host "  [3] Terminal -> Grafana (minikube service)..." -ForegroundColor Magenta
        try {
            $grafanaCmd = @"
`$host.UI.RawUI.WindowTitle = 'Grafana -- Collector'
Write-Host 'Ouverture Grafana' -ForegroundColor Magenta
Write-Host 'Si le navigateur ne s''ouvre pas: minikube service monitoring-grafana -n monitoring --url' -ForegroundColor DarkGray
minikube service monitoring-grafana -n monitoring
"@
            Open-NewTerminal -Title "Grafana" -Cmd $grafanaCmd
            Write-OK "Terminal Grafana ouvert (ouverture navigateur automatique)"
        } catch {
            Write-Warn "Impossible d'ouvrir Grafana : $($_.Exception.Message)"
            Write-Warn "Lancez manuellement : minikube service monitoring-grafana -n monitoring"
        }
    }

    # Test HTTPS apres stabilisation du tunnel (plusieurs tentatives)
    Write-Host ""
    Write-Host "  Test HTTPS ..." -NoNewline
    $httpsOk = $false
    $httpsDeadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $httpsDeadline) {
        Start-Sleep -Seconds 5
        try {
            $handler = New-Object System.Net.Http.HttpClientHandler
            $handler.ServerCertificateCustomValidationCallback = { $true }
            $client  = New-Object System.Net.Http.HttpClient($handler)
            $client.Timeout = [TimeSpan]::FromSeconds(5)
            $resp = $client.GetAsync("https://collector.local/api/catalog/items").Result
            if ($resp.StatusCode -ne 0) { $httpsOk = $true; break }
        } catch { }
        Write-Host "." -NoNewline
    }
    if ($httpsOk) {
        Write-Host " OK" -ForegroundColor Green
        Write-OK "HTTPS OK : https://collector.local/api/catalog/items ($($resp.StatusCode))"
    } else {
        Write-Host ""
        Write-Warn "HTTPS pas encore joignable. Verifier :"
        Write-Warn "  - minikube tunnel tourne bien (terminal admin)"
        Write-Warn "  - kubectl get pods -n collector  (tous 1/1 Ready ?)"
    }
} else {
    Write-Warn "SkipTunnel -- terminaux non ouverts. Lancer manuellement :"
    Write-Host "    (admin) minikube tunnel"
    Write-Host "    Puis ouvrir : https://collector.local/"
}

# ==============================================================================
# 9. Resume URLs
# ==============================================================================
Write-Banner "URLs Collector.shop"
Write-Host ""
Write-Host "  APIs HTTPS" -ForegroundColor White
Write-Host "    https://collector.local/api/catalog/items" -ForegroundColor Green
Write-Host "    https://collector.local/api/auth/login"    -ForegroundColor Green
Write-Host "    https://collector.local/api/orders/me"     -ForegroundColor Green
Write-Host "    https://collector.local/api/notifications" -ForegroundColor Green
Write-Host ""
Write-Host "  Metriques   https://collector.local/metrics"         -ForegroundColor Green
Write-Host "  Swagger     https://collector.local/api/catalog/docs" -ForegroundColor Green
Write-Host "  Frontend    http://localhost:5173"                    -ForegroundColor Green
Write-Host "  Note        https://collector.local/ -> 404 attendu (pas de route '/' dans l'Ingress)" -ForegroundColor DarkGray
Write-Host "  RabbitMQ    http://${MINIKUBE_IP}:31672"             -ForegroundColor Green
if (-not $SkipMonitoring) {
    Write-Host "  Grafana     ouvert automatiquement" -ForegroundColor Green
}
Write-Host ""
Write-Host "  Commandes utiles :" -ForegroundColor DarkGray
Write-Host "    kubectl get pods -n collector -w"
Write-Host "    kubectl logs -n collector -l app=catalog-service -f"
Write-Host "    kubectl top pods -n collector"
Write-Host "    kubectl get certificate -n collector"
Write-Host ""
Write-OK "Pret !"
