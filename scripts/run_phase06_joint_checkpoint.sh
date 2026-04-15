#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RESULTS_DIR="${CHECKPOINT_OUTPUT_DIR:-/tmp/mailerweb_phase06_checkpoint_$(date -u +%Y%m%d-%H%M%SZ)}"
BASE_URL="${CHECKPOINT_BASE_URL:-http://127.0.0.1:8000}"
SEED_USER_EMAIL="${SEED_USER_EMAIL:-user@example.com}"
SEED_USER_PASSWORD="${SEED_USER_PASSWORD:-secret}"

mkdir -p "$RESULTS_DIR"

declare -A SCENARIO_STATUS=()
SCENARIO_ORDER=(
  "AUTH-01"
  "AUTH-02"
  "AUTH-03"
  "AUTH-04"
  "ROOM-01"
  "ROOM-02"
  "ROOM-03"
  "ROOM-04"
  "ROOM-05"
  "ROOM-06"
  "ROOM-07"
)

ROOM_ID=""
ACCESS_TOKEN=""

print_summary() {
  echo
  echo "Checkpoint summary"
  for scenario in "${SCENARIO_ORDER[@]}"; do
    echo "- ${scenario}: ${SCENARIO_STATUS[$scenario]:-NOT_RUN}"
  done
  echo "Results directory: $RESULTS_DIR"
}

cleanup() {
  local exit_code=$?
  (
    cd "$REPO_ROOT"
    docker compose down -v --remove-orphans >"$RESULTS_DIR/docker-compose-down.txt" 2>&1 || true
  )
  print_summary
  exit "$exit_code"
}

trap cleanup EXIT

log() {
  echo "[phase06-checkpoint] $*"
}

run_scenario() {
  local scenario_id="$1"
  local fn_name="$2"

  log "Running ${scenario_id}"
  if "$fn_name"; then
    SCENARIO_STATUS["$scenario_id"]="PASS"
  else
    SCENARIO_STATUS["$scenario_id"]="FAIL"
    return 1
  fi
}

wait_for_backend() {
  local health_file="$RESULTS_DIR/health.txt"
  local attempt
  for attempt in $(seq 1 60); do
    local status
    status="$(curl -sS -o "$health_file.body" -w "%{http_code}" "$BASE_URL/health" || true)"
    if [[ "$status" == "200" ]]; then
      {
        echo "HTTP $status"
        cat "$health_file.body"
        echo
      } >"$health_file"
      return 0
    fi
    sleep 1
  done

  echo "Backend did not become ready at $BASE_URL" >&2
  return 1
}

run_http_request() {
  local method="$1"
  local path="$2"
  local output_file="$3"
  local payload="${4:-}"
  local token="${5:-}"

  local body_file="${output_file%.txt}.body.json"
  local -a curl_args=(
    -sS
    -o "$body_file"
    -w "%{http_code}"
    -X "$method"
    -H "Accept: application/json"
  )

  if [[ -n "$payload" ]]; then
    curl_args+=(-H "Content-Type: application/json" --data "$payload")
  fi

  if [[ -n "$token" ]]; then
    curl_args+=(-H "Authorization: Bearer $token")
  fi

  local status
  status="$(curl "${curl_args[@]}" "$BASE_URL$path")"

  {
    echo "HTTP $status"
    cat "$body_file"
    echo
  } >"$output_file"

  printf '%s' "$status"
}

assert_json() {
  local json_file="$1"
  local code="$2"
  python3 - "$json_file" <<PY
import json
from pathlib import Path

payload = json.loads(Path("$json_file").read_text())
$code
PY
}

scenario_auth_01() {
  local output_file="$RESULTS_DIR/auth-login-valid.txt"
  local status
  status="$(run_http_request "POST" "/auth/login" "$output_file" "{\"email\":\"$SEED_USER_EMAIL\",\"password\":\"$SEED_USER_PASSWORD\"}")"
  [[ "$status" == "200" ]]
  assert_json "${output_file%.txt}.body.json" '
assert payload["access_token"]
assert payload["token_type"] == "bearer"
assert payload["user"]["email"] == "'"$SEED_USER_EMAIL"'"
'
  ACCESS_TOKEN="$(python3 - "${output_file%.txt}.body.json" <<'PY'
import json
import sys
from pathlib import Path
print(json.loads(Path(sys.argv[1]).read_text())["access_token"])
PY
)"
}

scenario_auth_02() {
  local output_file="$RESULTS_DIR/auth-login-invalid.txt"
  local status
  status="$(run_http_request "POST" "/auth/login" "$output_file" "{\"email\":\"$SEED_USER_EMAIL\",\"password\":\"wrong-password\"}")"
  [[ "$status" == "401" ]]
}

scenario_auth_03() {
  local output_file="$RESULTS_DIR/auth-me-valid.txt"
  local status
  status="$(run_http_request "GET" "/auth/me" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]
  assert_json "${output_file%.txt}.body.json" '
assert payload["email"] == "'"$SEED_USER_EMAIL"'"
'
}

scenario_auth_04() {
  local output_file="$RESULTS_DIR/auth-me-no-token.txt"
  local status
  status="$(run_http_request "GET" "/auth/me" "$output_file")"
  [[ "$status" == "401" ]]
}

scenario_room_01() {
  local output_file="$RESULTS_DIR/rooms-create-valid.txt"
  local room_name="Sala checkpoint script"
  local status
  status="$(run_http_request "POST" "/rooms" "$output_file" "{\"name\":\"$room_name\",\"capacity\":10}" "$ACCESS_TOKEN")"
  [[ "$status" == "201" ]]
  assert_json "${output_file%.txt}.body.json" '
assert payload["id"]
assert payload["name"] == "Sala checkpoint script"
assert payload["capacity"] == 10
'
  ROOM_ID="$(python3 - "${output_file%.txt}.body.json" <<'PY'
import json
import sys
from pathlib import Path
print(json.loads(Path(sys.argv[1]).read_text())["id"])
PY
)"
}

scenario_room_02() {
  local output_file="$RESULTS_DIR/rooms-duplicate.txt"
  local status
  status="$(run_http_request "POST" "/rooms" "$output_file" "{\"name\":\"Sala checkpoint script\",\"capacity\":10}" "$ACCESS_TOKEN")"
  [[ "$status" == "409" ]]
}

scenario_room_03() {
  local output_file="$RESULTS_DIR/rooms-invalid-capacity.txt"
  local status
  status="$(run_http_request "POST" "/rooms" "$output_file" "{\"name\":\"Sala capacidade invalida\",\"capacity\":0}" "$ACCESS_TOKEN")"
  [[ "$status" == "422" ]]
}

scenario_room_04() {
  local output_file="$RESULTS_DIR/rooms-list.txt"
  local status
  status="$(run_http_request "GET" "/rooms" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]
  assert_json "${output_file%.txt}.body.json" '
assert isinstance(payload, list)
assert any(item["id"] == "'"$ROOM_ID"'" and item["name"] == "Sala checkpoint script" for item in payload)
'
}

scenario_room_05() {
  local output_file="$RESULTS_DIR/rooms-list-no-token.txt"
  local status
  status="$(run_http_request "GET" "/rooms" "$output_file")"
  [[ "$status" == "401" ]]
}

scenario_room_06() {
  local output_file="$RESULTS_DIR/rooms-detail-valid.txt"
  local status
  status="$(run_http_request "GET" "/rooms/$ROOM_ID" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]
  assert_json "${output_file%.txt}.body.json" '
assert payload["id"] == "'"$ROOM_ID"'"
'
}

scenario_room_07() {
  local output_file="$RESULTS_DIR/rooms-detail-missing.txt"
  local status
  status="$(run_http_request "GET" "/rooms/00000000-0000-0000-0000-000000000001" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "404" ]]
}

log "Results will be written to $RESULTS_DIR"

(
  cd "$REPO_ROOT"
  docker compose up -d --build postgres mailpit backend
)

wait_for_backend

(
  cd "$REPO_ROOT"
  docker compose exec -T backend sh -lc 'cd /app && alembic upgrade head'
  docker compose exec -T backend sh -lc 'cd /app && alembic current' >"$RESULTS_DIR/alembic-current.txt"
  docker compose exec -T backend python -m app.seed >"$RESULTS_DIR/seed-user.txt"
  docker compose exec -T backend sh -lc 'cd /app && pytest -q tests/integration/test_auth_rooms.py' | tee "$RESULTS_DIR/pytest-output.txt"
)

run_scenario "AUTH-01" scenario_auth_01
run_scenario "AUTH-02" scenario_auth_02
run_scenario "AUTH-03" scenario_auth_03
run_scenario "AUTH-04" scenario_auth_04
run_scenario "ROOM-01" scenario_room_01
run_scenario "ROOM-02" scenario_room_02
run_scenario "ROOM-03" scenario_room_03
run_scenario "ROOM-04" scenario_room_04
run_scenario "ROOM-05" scenario_room_05
run_scenario "ROOM-06" scenario_room_06
run_scenario "ROOM-07" scenario_room_07

log "Checkpoint completed successfully"
