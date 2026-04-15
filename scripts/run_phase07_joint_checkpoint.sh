#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RESULTS_DIR="${CHECKPOINT_OUTPUT_DIR:-/tmp/mailerweb_phase07_checkpoint_$(date -u +%Y%m%d-%H%M%SZ)}"
BASE_URL="${CHECKPOINT_BASE_URL:-http://127.0.0.1:8000}"
SEED_USER_EMAIL="${SEED_USER_EMAIL:-user@example.com}"
SEED_USER_PASSWORD="${SEED_USER_PASSWORD:-secret}"

mkdir -p "$RESULTS_DIR"

declare -A SCENARIO_STATUS=()
SCENARIO_ORDER=(
  "BOOK-01"
  "BOOK-02"
  "BOOK-03"
  "BOOK-04"
  "BOOK-05"
  "BOOK-06"
  "BOOK-07"
  "BOOK-08"
  "BOOK-09"
  "BOOK-10"
)

ROOM_ID=""
BOOKING_ID=""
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
  echo "[phase07-checkpoint] $*"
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
import sys
from pathlib import Path

payload = json.loads(Path(sys.argv[1]).read_text())
$code
PY
}

extract_json_field() {
  local json_file="$1"
  local expression="$2"
  python3 - "$json_file" "$expression" <<'PY'
import json
import sys
from pathlib import Path

payload = json.loads(Path(sys.argv[1]).read_text())
print(eval(sys.argv[2], {"payload": payload}))
PY
}

reset_checkpoint_tables() {
  (
    cd "$REPO_ROOT"
    docker compose exec -T postgres sh -lc \
      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "TRUNCATE TABLE bookings, rooms CASCADE;"'
  ) >"$RESULTS_DIR/db-reset.txt"
}

login_seed_user() {
  local output_file="$RESULTS_DIR/auth-login-valid.txt"
  local status

  status="$(run_http_request "POST" "/auth/login" "$output_file" "{\"email\":\"$SEED_USER_EMAIL\",\"password\":\"$SEED_USER_PASSWORD\"}")"
  [[ "$status" == "200" ]]

  assert_json "${output_file%.txt}.body.json" '
assert payload["access_token"]
assert payload["token_type"] == "bearer"
assert payload["user"]["email"] == "'"$SEED_USER_EMAIL"'"
'

  ACCESS_TOKEN="$(extract_json_field "${output_file%.txt}.body.json" 'payload["access_token"]')"
}

create_room_for_bookings() {
  local output_file="$RESULTS_DIR/rooms-create-for-bookings.txt"
  local room_name="Sala checkpoint bookings"
  local status

  status="$(run_http_request "POST" "/rooms" "$output_file" "{\"name\":\"$room_name\",\"capacity\":12}" "$ACCESS_TOKEN")"
  [[ "$status" == "201" ]]

  assert_json "${output_file%.txt}.body.json" '
assert payload["id"]
assert payload["name"] == "Sala checkpoint bookings"
assert payload["capacity"] == 12
'

  ROOM_ID="$(extract_json_field "${output_file%.txt}.body.json" 'payload["id"]')"
}

scenario_book_01() {
  local output_file="$RESULTS_DIR/booking-create-valid.txt"
  local payload
  local status

  payload="$(python3 - "$ROOM_ID" <<'PY'
import json
import sys

print(json.dumps({
    "title": "Checkpoint booking",
    "room_id": sys.argv[1],
    "start_at": "2026-04-15T14:00:00Z",
    "end_at": "2026-04-15T15:00:00Z",
    "participants": ["ana@empresa.com", "bruno@empresa.com"]
}))
PY
)"

  status="$(run_http_request "POST" "/bookings" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "201" ]]

  assert_json "${output_file%.txt}.body.json" '
assert payload["id"]
assert payload["status"] == "active"
assert payload["room_id"] == "'"$ROOM_ID"'"
assert payload["participants"] == ["ana@empresa.com", "bruno@empresa.com"]
'

  BOOKING_ID="$(extract_json_field "${output_file%.txt}.body.json" 'payload["id"]')"
}

scenario_book_02() {
  local output_file="$RESULTS_DIR/booking-inverted-range.txt"
  local payload
  local status

  payload="$(python3 - "$ROOM_ID" <<'PY'
import json
import sys

print(json.dumps({
    "title": "Intervalo invertido",
    "room_id": sys.argv[1],
    "start_at": "2026-04-15T16:00:00Z",
    "end_at": "2026-04-15T15:00:00Z",
    "participants": ["ana@empresa.com"]
}))
PY
)"

  status="$(run_http_request "POST" "/bookings" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "422" ]]
  assert_json "${output_file%.txt}.body.json" 'assert "detail" in payload'
}

scenario_book_03() {
  local output_file="$RESULTS_DIR/booking-short-duration.txt"
  local payload
  local status

  payload="$(python3 - "$ROOM_ID" <<'PY'
import json
import sys

print(json.dumps({
    "title": "Curta demais",
    "room_id": sys.argv[1],
    "start_at": "2026-04-15T14:00:00Z",
    "end_at": "2026-04-15T14:10:00Z",
    "participants": ["ana@empresa.com"]
}))
PY
)"

  status="$(run_http_request "POST" "/bookings" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "422" ]]
  assert_json "${output_file%.txt}.body.json" 'assert "detail" in payload'
}

scenario_book_04() {
  local output_file="$RESULTS_DIR/booking-long-duration.txt"
  local payload
  local status

  payload="$(python3 - "$ROOM_ID" <<'PY'
import json
import sys

print(json.dumps({
    "title": "Longa demais",
    "room_id": sys.argv[1],
    "start_at": "2026-04-15T08:00:00Z",
    "end_at": "2026-04-15T17:30:00Z",
    "participants": ["ana@empresa.com"]
}))
PY
)"

  status="$(run_http_request "POST" "/bookings" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "422" ]]
  assert_json "${output_file%.txt}.body.json" 'assert "detail" in payload'
}

scenario_book_05() {
  local output_file="$RESULTS_DIR/booking-missing-timezone.txt"
  local payload
  local status

  payload="$(python3 - "$ROOM_ID" <<'PY'
import json
import sys

print(json.dumps({
    "title": "Sem timezone",
    "room_id": sys.argv[1],
    "start_at": "2026-04-15T14:00:00",
    "end_at": "2026-04-15T15:00:00",
    "participants": ["ana@empresa.com"]
}))
PY
)"

  status="$(run_http_request "POST" "/bookings" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "422" ]]
  assert_json "${output_file%.txt}.body.json" 'assert "detail" in payload'
}

scenario_book_06() {
  local output_file="$RESULTS_DIR/booking-update-valid.txt"
  local payload
  local status

  payload="$(python3 - "$ROOM_ID" <<'PY'
import json
import sys

print(json.dumps({
    "title": "Checkpoint booking atualizado",
    "room_id": sys.argv[1],
    "start_at": "2026-04-15T16:00:00Z",
    "end_at": "2026-04-15T17:00:00Z",
    "participants": ["ana@empresa.com", "ANA@empresa.com", "carla@empresa.com"]
}))
PY
)"

  status="$(run_http_request "PUT" "/bookings/$BOOKING_ID" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]

  assert_json "${output_file%.txt}.body.json" '
assert payload["id"] == "'"$BOOKING_ID"'"
assert payload["title"] == "Checkpoint booking atualizado"
assert payload["participants"] == ["ana@empresa.com", "carla@empresa.com"]
'
}

scenario_book_07() {
  local output_file="$RESULTS_DIR/booking-cancel-valid.txt"
  local detail_file="$RESULTS_DIR/booking-detail-after-cancel.txt"
  local cancel_status
  local detail_status

  cancel_status="$(run_http_request "POST" "/bookings/$BOOKING_ID/cancel" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$cancel_status" == "200" ]]

  assert_json "${output_file%.txt}.body.json" '
assert payload["id"] == "'"$BOOKING_ID"'"
assert payload["status"] == "canceled"
assert payload["canceled_at"] is not None
'

  detail_status="$(run_http_request "GET" "/bookings/$BOOKING_ID" "$detail_file" "" "$ACCESS_TOKEN")"
  [[ "$detail_status" == "200" ]]

  assert_json "${detail_file%.txt}.body.json" '
assert payload["id"] == "'"$BOOKING_ID"'"
assert payload["status"] == "canceled"
assert payload["canceled_at"] is not None
'
}

scenario_book_08() {
  local output_file="$RESULTS_DIR/booking-cancel-repeated.txt"
  local status

  status="$(run_http_request "POST" "/bookings/$BOOKING_ID/cancel" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "422" ]]
  assert_json "${output_file%.txt}.body.json" 'assert "detail" in payload'
}

scenario_book_09() {
  local output_file="$RESULTS_DIR/booking-list.txt"
  local status

  status="$(run_http_request "GET" "/bookings" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]

  assert_json "${output_file%.txt}.body.json" '
assert isinstance(payload, list)
assert any(item["id"] == "'"$BOOKING_ID"'" for item in payload)
'
}

scenario_book_10() {
  local output_file="$RESULTS_DIR/booking-detail-valid.txt"
  local status

  status="$(run_http_request "GET" "/bookings/$BOOKING_ID" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]

  assert_json "${output_file%.txt}.body.json" '
assert payload["id"] == "'"$BOOKING_ID"'"
'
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
  docker compose exec -T backend sh -lc 'cd /app && pytest -q tests/integration/test_auth_rooms.py tests/integration/test_bookings_core.py' | tee "$RESULTS_DIR/pytest-output.txt"
)

reset_checkpoint_tables
login_seed_user
create_room_for_bookings

run_scenario "BOOK-01" scenario_book_01
run_scenario "BOOK-02" scenario_book_02
run_scenario "BOOK-03" scenario_book_03
run_scenario "BOOK-04" scenario_book_04
run_scenario "BOOK-05" scenario_book_05
run_scenario "BOOK-06" scenario_book_06
run_scenario "BOOK-07" scenario_book_07
run_scenario "BOOK-08" scenario_book_08
run_scenario "BOOK-09" scenario_book_09
run_scenario "BOOK-10" scenario_book_10

log "Checkpoint completed successfully"
