#!/usr/bin/env bash
# Single-file deployment for OpenTools (same workflow as the LifeOS script, minus the database steps).
# Usage: ./deploy.sh BRANCH VERSION      e.g. ./deploy.sh main v0.5.0
# Per-server settings (port, domain) can live in .deploy.env (see below), so no environment variables are needed.
# Optional environment: OPENTOOLS_PORT (default 8080), OPENTOOLS_BIND (default 127.0.0.1; 0.0.0.0 to expose
# directly), DEPLOY_ENV_FILE (default .env.production, optional), DEPLOY_COMPOSE_FILE, DEPLOY_APP_NAME,
# DEPLOY_HEALTHCHECK_URL, DEPLOY_KEEP_VERSIONS (default 3), SITE_URL (public origin for the sitemap; defaults to
# https://$DEPLOY_DOMAIN when DEPLOY_DOMAIN is set).
set -Eeuo pipefail
{ # whole script is one compound command: bash reads it fully before running, so `git pull` replacing this file mid-run is safe

usage() {
  echo "Usage: ./deploy.sh BRANCH VERSION" >&2
  echo "Example: ./deploy.sh main v0.5.0" >&2
  exit 2
}

[[ $# -eq 2 ]] || usage
branch="$1"
version="$2"

git check-ref-format --branch "$branch" >/dev/null || {
  echo "Invalid Git branch: $branch" >&2
  exit 2
}
[[ "$version" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && ${#version} -le 120 ]] || {
  echo "Invalid version tag: use up to 120 letters, digits, dots, underscores, or hyphens." >&2
  exit 2
}

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$repo_root"

# Optional per-server settings in .deploy.env (untracked, gitignored), one KEY=VALUE per line, so the deploy is just
# ./deploy.sh BRANCH VERSION. Only these keys are read; real environment variables win over the file.
if [[ -f .deploy.env ]]; then
  while IFS='=' read -r key value; do
    case "$key" in
      OPENTOOLS_PORT|OPENTOOLS_BIND|DEPLOY_DOMAIN|SITE_URL|DEPLOY_KEEP_VERSIONS|DEPLOY_APP_NAME|DEPLOY_COMPOSE_FILE|DEPLOY_HEALTHCHECK_URL|DEPLOY_ENV_FILE)
        [[ -n "${!key:-}" ]] || export "$key=${value}" ;;
    esac
  done < <(grep -E '^[A-Z_]+=' .deploy.env || true)
fi

compose_file="${DEPLOY_COMPOSE_FILE:-docker-compose.prod.yml}"
env_file="${DEPLOY_ENV_FILE:-.env.production}"
port="${OPENTOOLS_PORT:-8080}"
keep="${DEPLOY_KEEP_VERSIONS:-3}"
health_url="${DEPLOY_HEALTHCHECK_URL:-http://127.0.0.1:${port}/api/v1/health}"
[[ "$port" =~ ^[0-9]+$ && "$port" -ge 1 && "$port" -le 65535 ]] || { echo "Invalid OPENTOOLS_PORT: $port" >&2; exit 2; }
[[ "$keep" =~ ^[0-9]+$ && "$keep" -ge 1 ]] || { echo "DEPLOY_KEEP_VERSIONS must be a positive integer" >&2; exit 2; }

# The public origin is baked into the web image at build time (sitemap.xml, canonical and Open Graph URLs). With
# DEPLOY_DOMAIN set it defaults to https://<domain>; an explicit SITE_URL in the environment wins. Without either,
# the build emits robots.txt without a Sitemap line and no sitemap.xml (no domain is invented).
if [[ -n "${DEPLOY_DOMAIN:-}" ]]; then
  [[ "$DEPLOY_DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || { echo "Invalid DEPLOY_DOMAIN: $DEPLOY_DOMAIN" >&2; exit 2; }
  export SITE_URL="${SITE_URL:-https://${DEPLOY_DOMAIN}}"
fi

[[ -f "$compose_file" ]] || { echo "Compose file not found: $compose_file" >&2; exit 1; }
command -v docker >/dev/null || { echo "docker is not installed" >&2; exit 1; }
docker compose version >/dev/null || { echo "Docker Compose v2 is required" >&2; exit 1; }
command -v git >/dev/null || { echo "git is not installed" >&2; exit 1; }
command -v curl >/dev/null || { echo "curl is not installed" >&2; exit 1; }
command -v python3 >/dev/null || { echo "python3 is required for health response validation" >&2; exit 1; }

# Refuse to deploy over local edits (deploy.sh itself may differ only in file mode).
if ! git diff --quiet -- . ':(exclude)deploy.sh' || ! git diff --cached --quiet || [[ -n "$(git ls-files --others --exclude-standard)" ]]; then
  echo "Working tree has uncommitted or untracked source files. Commit/stash/inspect them before deploying." >&2
  git status --short >&2
  exit 1
fi
script_numstat="$(git diff --numstat -- deploy.sh)"
if [[ -n "$script_numstat" && "$script_numstat" != $'0\t0\tdeploy.sh' ]]; then
  echo "deploy.sh has content changes. Commit/stash them before deploying." >&2
  exit 1
fi

app_name="${DEPLOY_APP_NAME:-$(basename "$repo_root" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9_-]+/-/g; s/^[^a-z0-9]+//')}"
[[ "$app_name" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || {
  echo "Invalid Compose app name: $app_name (set DEPLOY_APP_NAME to a valid lowercase name)." >&2
  exit 1
}
export DEPLOY_IMAGE_PREFIX="${DEPLOY_IMAGE_PREFIX:-$app_name}"
export DEPLOY_VERSION="$version"
export OPENTOOLS_PORT="$port"

compose=(docker compose --project-name "$app_name" -f "$compose_file")
# The env file is optional: OpenTools needs no secrets. Use it only for non-secret overrides.
[[ -f "$env_file" ]] && compose+=(--env-file "$env_file")

echo "Fetching branch $branch..."
git fetch origin --prune
git show-ref --verify --quiet "refs/remotes/origin/$branch" || {
  echo "Remote branch origin/$branch was not found." >&2
  exit 1
}
if git show-ref --verify --quiet "refs/heads/$branch"; then
  git switch "$branch"
else
  git switch --track -c "$branch" "origin/$branch"
fi
git pull --ff-only origin "$branch"

commit="$(git rev-parse --short HEAD)"
echo "Preparing $app_name version $version from $branch ($commit)."
"${compose[@]}" config -q

for service in backend web; do
  image="${DEPLOY_IMAGE_PREFIX}-${service}:${version}"
  if docker image inspect "$image" >/dev/null 2>&1; then
    echo "Image tag already exists: $image. Choose a new version name." >&2
    exit 1
  fi
done

echo "Building version-tagged Docker images (one at a time: the host is small and shared)..."
export COMPOSE_PARALLEL_LIMIT=1
export DOCKER_BUILDKIT=1
"${compose[@]}" build

echo "Starting version $version (stateless: no database or volumes to migrate or back up)..."
"${compose[@]}" up -d --no-build --force-recreate

echo "Waiting for healthy response at $health_url (up to 3 minutes)..."
healthy=false
for _ in $(seq 1 36); do
  if response="$(curl --max-time 5 -fsS "$health_url" 2>/dev/null)" && \
    printf '%s' "$response" | python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("status") == "ok" else 1)' 2>/dev/null; then
    healthy=true
    break
  fi
  sleep 5
done

if [[ "$healthy" != true ]]; then
  echo "Health check did not return status=ok. Deployment remains running for inspection; no automatic rollback was attempted." >&2
  "${compose[@]}" ps >&2 || true
  "${compose[@]}" logs --tail=100 backend web >&2 || true
  exit 1
fi

# Verify the tool registry is served through the web proxy too (frontend -> nginx -> backend).
tools_url="${health_url%/health}/tools"
curl --max-time 10 -fsS "$tools_url" | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if isinstance(d, list) and d else 1)' || {
  echo "The tools endpoint did not return a non-empty list: $tools_url" >&2
  exit 1
}

# Optional: when DEPLOY_DOMAIN is set (for example tools.example.com), check the public URL too. Warn only,
# because DNS and TLS are set up outside this script and may legitimately not be ready on a first deploy.
if [[ -n "${DEPLOY_DOMAIN:-}" ]]; then
  [[ "$DEPLOY_DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || { echo "Invalid DEPLOY_DOMAIN: $DEPLOY_DOMAIN" >&2; exit 2; }
  if curl --max-time 10 -fsS "https://${DEPLOY_DOMAIN}/api/v1/health" >/dev/null 2>&1; then
    echo "Public check OK: https://${DEPLOY_DOMAIN}/api/v1/health"
  else
    echo "WARNING: https://${DEPLOY_DOMAIN}/api/v1/health did not answer. Check DNS, the host Nginx block and the certificate (docs/OPERATIONS.md)." >&2
  fi
fi

echo "Cleaning up application images older than the $keep most recent versions..."
repositories=("${DEPLOY_IMAGE_PREFIX}-backend" "${DEPLOY_IMAGE_PREFIX}-web")
primary="${repositories[0]}"
mapfile -t tags < <(docker image ls --format '{{.Tag}}' "$primary" | sort -u)
dated=()
for tag in "${tags[@]}"; do
  [[ -n "$tag" && "$tag" != "<none>" ]] || continue
  created_at="$(docker image inspect --format '{{.Created}}' "$primary:$tag" 2>/dev/null)" || continue
  dated+=("$created_at"$'\t'"$tag")
done

mapfile -t ordered < <(printf '%s\n' "${dated[@]}" | sort -r | cut -f2-)
retained=("$version")
for tag in "${ordered[@]}"; do
  [[ -n "$tag" && "$tag" != "$version" ]] || continue
  ((${#retained[@]} < keep)) || break
  retained+=("$tag")
done

for tag in "${tags[@]}"; do
  [[ -n "$tag" && "$tag" != "<none>" ]] || continue
  skip=false
  for r in "${retained[@]}"; do
    [[ "$tag" == "$r" ]] && { skip=true; break; }
  done
  [[ "$skip" == true ]] && continue
  for repository in "${repositories[@]}"; do
    image="$repository:$tag"
    if docker image inspect "$image" >/dev/null 2>&1; then
      if docker image rm "$image" >/dev/null; then
        echo "Removed old image tag $image."
      else
        echo "Could not remove $image (it may still be used by a container); leaving it in place." >&2
      fi
    fi
  done
done
echo "Retaining image versions: ${retained[*]}"

echo "Deployment healthy: $app_name version $version ($commit) on port $port."
"${compose[@]}" ps
exit 0
}
