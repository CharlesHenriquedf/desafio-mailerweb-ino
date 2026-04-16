#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND_ROOT="$REPO_ROOT/apps/frontend"
RESULTS_DIR="${CHECKPOINT_OUTPUT_DIR:-/tmp/mailerweb_phase11_frontend_checkpoint_$(date -u +%Y%m%d-%H%M%SZ)}"
FRONTEND_BASE_URL="${CHECKPOINT_FRONTEND_BASE_URL:-http://localhost:5173}"
API_BASE_URL="${CHECKPOINT_API_BASE_URL:-http://localhost:8000}"
PLAYWRIGHT_CHROME_EXECUTABLE="${PLAYWRIGHT_CHROME_EXECUTABLE:-/usr/bin/google-chrome}"
POSTGRES_DB="${POSTGRES_DB:-mailerweb_booking}"
POSTGRES_USER="${POSTGRES_USER:-mailerweb}"

PREVIEW_PID=""
FULL_SUITE_EXIT=0
SMOKE_SUITE_EXIT=0

mkdir -p "$RESULTS_DIR"

summary_node() {
  local json_file="$1"
  local prefix="$2"

  if [[ ! -f "$json_file" ]]; then
    return 0
  fi

  node - "$json_file" "$prefix" <<'NODE'
const fs = require("node:fs");

const [, , jsonFile, prefix] = process.argv;
const payload = JSON.parse(fs.readFileSync(jsonFile, "utf8"));

function visitSuite(suite, lines) {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const results = test.results ?? [];
      const statuses = results.map((result) => result.status).filter(Boolean);
      const failed = statuses.some((status) => status !== "passed");
      const status = failed ? "FAIL" : statuses.includes("passed") ? "PASS" : "NOT_RUN";
      lines.push(`${prefix}${spec.title ?? test.title ?? "unknown"}: ${status}`);
    }
  }

  for (const child of suite.suites ?? []) {
    visitSuite(child, lines);
  }
}

const lines = [];
for (const suite of payload.suites ?? []) {
  visitSuite(suite, lines);
}

for (const line of lines) {
  console.log(line);
}
NODE
}

print_summary() {
  local summary_file="$RESULTS_DIR/summary.txt"
  {
    echo "Phase 11 frontend checkpoint summary"
    echo "- build: ${BUILD_STATUS:-NOT_RUN}"
    echo "- automated_suite: ${AUTOMATED_STATUS:-NOT_RUN}"
    echo "- smoke_suite: ${SMOKE_STATUS:-NOT_RUN}"
    echo "- results_dir: $RESULTS_DIR"
    summary_node "$RESULTS_DIR/frontend-e2e.json" "  [full] "
    summary_node "$RESULTS_DIR/frontend-smoke.json" "  [smoke] "
  } | tee "$summary_file"
}

cleanup() {
  local exit_code=$?

  if [[ -n "$PREVIEW_PID" ]]; then
    kill "$PREVIEW_PID" >/dev/null 2>&1 || true
    wait "$PREVIEW_PID" >/dev/null 2>&1 || true
  fi

  (
    cd "$REPO_ROOT"
    docker compose down -v --remove-orphans >"$RESULTS_DIR/docker-compose-down.txt" 2>&1 || true
  )

  print_summary
  exit "$exit_code"
}

trap cleanup EXIT

log() {
  echo "[phase11-frontend-checkpoint] $*"
}

wait_http() {
  local url="$1"
  local output_file="$2"
  local timeout="${3:-90}"
  local deadline=$((SECONDS + timeout))

  while (( SECONDS < deadline )); do
    local status
    status="$(curl -sS -o "$output_file.body" -w "%{http_code}" "$url" 2>/dev/null || true)"
    if [[ "$status" =~ ^(200|304|404)$ ]]; then
      {
        echo "HTTP $status"
        cat "$output_file.body"
        echo
      } >"$output_file"
      return 0
    fi
    sleep 1
  done

  echo "endpoint not ready: $url" >&2
  return 1
}

reset_domain_tables() {
  (
    cd "$REPO_ROOT"
    docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
      -c "TRUNCATE TABLE email_deliveries, outbox_events, bookings, rooms CASCADE;"
  ) >"$RESULTS_DIR/db-reset.txt"
}

run_playwright_suite() {
  local suite_name="$1"
  local script_name="$2"
  local text_output="$3"
  local json_output="$4"
  local output_dir="$5"

  (
    cd "$FRONTEND_ROOT"
    PLAYWRIGHT_BASE_URL="$FRONTEND_BASE_URL" \
    PLAYWRIGHT_API_URL="$API_BASE_URL" \
    PLAYWRIGHT_CHROME_EXECUTABLE="$PLAYWRIGHT_CHROME_EXECUTABLE" \
    PLAYWRIGHT_JSON_OUTPUT="$json_output" \
    PLAYWRIGHT_OUTPUT_DIR="$output_dir" \
    npm run "$script_name"
  ) | tee "$text_output"
}

log "Installing frontend dependencies"
(
  cd "$FRONTEND_ROOT"
  npm install
) >"$RESULTS_DIR/frontend-npm-install.txt" 2>&1

log "Building frontend"
BUILD_STATUS="FAIL"
(
  cd "$FRONTEND_ROOT"
  npm run build
) >"$RESULTS_DIR/frontend-build.txt" 2>&1
BUILD_STATUS="PASS"

log "Validating compose configuration"
(
  cd "$REPO_ROOT"
  docker compose config
) >"$RESULTS_DIR/docker-compose-config.txt" 2>&1

log "Starting backend stack"
(
  cd "$REPO_ROOT"
  docker compose up -d --build postgres mailpit backend
) >"$RESULTS_DIR/docker-compose-up.txt" 2>&1

wait_http "$API_BASE_URL/health" "$RESULTS_DIR/backend-health.txt" 120
reset_domain_tables

log "Starting frontend preview on host"
(
  cd "$FRONTEND_ROOT"
  npx vite preview --host 127.0.0.1 --port 5173
) >"$RESULTS_DIR/frontend-preview.txt" 2>&1 &
PREVIEW_PID="$!"

wait_http "$FRONTEND_BASE_URL" "$RESULTS_DIR/frontend-preview-health.txt" 120

AUTOMATED_STATUS="FAIL"
set +e
run_playwright_suite \
  "full" \
  "test:e2e" \
  "$RESULTS_DIR/frontend-e2e.txt" \
  "$RESULTS_DIR/frontend-e2e.json" \
  "$RESULTS_DIR/playwright-full"
FULL_SUITE_EXIT=$?
set -e
if [[ "$FULL_SUITE_EXIT" -eq 0 ]]; then
  AUTOMATED_STATUS="PASS"
fi

SMOKE_STATUS="FAIL"
if [[ "$FULL_SUITE_EXIT" -eq 0 ]]; then
  set +e
  run_playwright_suite \
    "smoke" \
    "test:e2e:smoke" \
    "$RESULTS_DIR/frontend-smoke.txt" \
    "$RESULTS_DIR/frontend-smoke.json" \
    "$RESULTS_DIR/playwright-smoke"
  SMOKE_SUITE_EXIT=$?
  set -e
  if [[ "$SMOKE_SUITE_EXIT" -eq 0 ]]; then
    SMOKE_STATUS="PASS"
  fi
else
  echo "Smoke suite skipped because the automated suite failed." >"$RESULTS_DIR/frontend-smoke.txt"
fi

if [[ "$FULL_SUITE_EXIT" -ne 0 ]]; then
  exit "$FULL_SUITE_EXIT"
fi

if [[ "$SMOKE_SUITE_EXIT" -ne 0 ]]; then
  exit "$SMOKE_SUITE_EXIT"
fi
