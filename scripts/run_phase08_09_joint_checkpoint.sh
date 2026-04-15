#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RESULTS_DIR="${CHECKPOINT_OUTPUT_DIR:-/tmp/mailerweb_phase08_09_checkpoint_$(date -u +%Y%m%d-%H%M%SZ)}"
BASE_URL="${CHECKPOINT_BASE_URL:-http://127.0.0.1:8000}"
SEED_USER_EMAIL="${SEED_USER_EMAIL:-user@example.com}"
SEED_USER_PASSWORD="${SEED_USER_PASSWORD:-secret}"
POSTGRES_DB="${POSTGRES_DB:-mailerweb_booking}"
POSTGRES_USER="${POSTGRES_USER:-mailerweb}"

mkdir -p "$RESULTS_DIR"

declare -A SCENARIO_STATUS=()
SCENARIO_ORDER=(
  "FLOW-01"
  "FLOW-02"
  "FLOW-03"
  "FLOW-04"
  "FLOW-05"
  "FLOW-06"
  "FLOW-07"
)

ACCESS_TOKEN=""

print_summary() {
  local summary_file="$RESULTS_DIR/summary.txt"
  {
    echo
    echo "Checkpoint summary"
    for scenario in "${SCENARIO_ORDER[@]}"; do
      echo "- ${scenario}: ${SCENARIO_STATUS[$scenario]:-NOT_RUN}"
    done
    echo "Results directory: $RESULTS_DIR"
  } | tee "$summary_file"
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
  echo "[phase08-09-checkpoint] $*"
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
    status="$(curl -sS -o "$health_file.body" -w "%{http_code}" "$BASE_URL/health" 2>/dev/null || true)"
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

db_query_to_file() {
  local sql="$1"
  local output_file="$2"
  (
    cd "$REPO_ROOT"
    docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$sql"
  ) >"$output_file"
}

db_scalar() {
  local sql="$1"
  (
    cd "$REPO_ROOT"
    docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "$sql"
  ) | tr -d '[:space:]'
}

reset_domain_tables() {
  db_query_to_file \
    "TRUNCATE TABLE email_deliveries, outbox_events, bookings, rooms CASCADE;" \
    "$RESULTS_DIR/db-reset.txt"
}

login_seed_user() {
  local output_file="$RESULTS_DIR/auth-login.txt"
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

create_room() {
  local room_name="$1"
  local output_file="$2"
  local status

  status="$(run_http_request "POST" "/rooms" "$output_file" "{\"name\":\"$room_name\",\"capacity\":12}" "$ACCESS_TOKEN")"
  [[ "$status" == "201" ]]
  extract_json_field "${output_file%.txt}.body.json" 'payload["id"]'
}

create_booking() {
  local room_id="$1"
  local title="$2"
  local start_at="$3"
  local end_at="$4"
  local participants_json="$5"
  local output_file="$6"
  local payload
  local status

  payload="$(cat <<JSON
{"title":"$title","room_id":"$room_id","start_at":"$start_at","end_at":"$end_at","participants":$participants_json}
JSON
)"
  status="$(run_http_request "POST" "/bookings" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "201" ]]
  extract_json_field "${output_file%.txt}.body.json" 'payload["id"]'
}

update_booking() {
  local booking_id="$1"
  local room_id="$2"
  local title="$3"
  local start_at="$4"
  local end_at="$5"
  local participants_json="$6"
  local output_file="$7"
  local payload
  local status

  payload="$(cat <<JSON
{"title":"$title","room_id":"$room_id","start_at":"$start_at","end_at":"$end_at","participants":$participants_json}
JSON
)"
  status="$(run_http_request "PUT" "/bookings/$booking_id" "$output_file" "$payload" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]
}

cancel_booking() {
  local booking_id="$1"
  local output_file="$2"
  local status

  status="$(run_http_request "POST" "/bookings/$booking_id/cancel" "$output_file" "" "$ACCESS_TOKEN")"
  [[ "$status" == "200" ]]
}

run_worker_once() {
  local output_file="$1"
  shift || true
  (
    cd "$REPO_ROOT"
    docker compose run --rm "$@" worker python -m app.worker.main --once
  ) >"$output_file"
}

scenario_flow_01() {
  reset_domain_tables
  local room_id
  local booking_id

  room_id="$(create_room "Sala flow 01" "$RESULTS_DIR/flow-01-room.txt")"
  booking_id="$(create_booking "$room_id" "FLOW-01 booking" "2026-04-16T09:00:00Z" "2026-04-16T10:00:00Z" '["ana@empresa.com","bruno@empresa.com"]' "$RESULTS_DIR/flow-01-booking-create.txt")"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-create-outbox-before.txt"
  [[ "$(db_scalar "select count(*) from outbox_events where event_type = 'BOOKING_CREATED' and status = 'pending';")" == "1" ]]
  [[ "$(db_scalar "select count(*) from email_deliveries;")" == "0" ]]

  run_worker_once "$RESULTS_DIR/flow-01-worker-once.txt"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-create-outbox-after.txt"
  db_query_to_file "select provider, delivery_key, sent_at from email_deliveries order by created_at;" "$RESULTS_DIR/email-deliveries-state.txt"

  [[ "$(db_scalar "select count(*) from outbox_events where event_type = 'BOOKING_CREATED' and status = 'processed';")" == "1" ]]
  [[ "$(db_scalar "select count(*) from email_deliveries;")" == "1" ]]
  [[ "$(db_scalar "select count(*) from email_deliveries where outbox_event_id in (select id from outbox_events where aggregate_id = '$booking_id');")" == "1" ]]
}

scenario_flow_02() {
  reset_domain_tables
  local room_id
  local booking_id

  room_id="$(create_room "Sala flow 02" "$RESULTS_DIR/flow-02-room.txt")"
  booking_id="$(create_booking "$room_id" "FLOW-02 create" "2026-04-16T10:30:00Z" "2026-04-16T11:30:00Z" '["ana@empresa.com"]' "$RESULTS_DIR/flow-02-booking-create.txt")"
  run_worker_once "$RESULTS_DIR/flow-02-worker-pre-update.txt"

  update_booking "$booking_id" "$room_id" "FLOW-02 update" "2026-04-16T12:00:00Z" "2026-04-16T13:00:00Z" '["ana@empresa.com","carla@empresa.com"]' "$RESULTS_DIR/flow-02-booking-update.txt"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-update-outbox-before.txt"
  [[ "$(db_scalar "select count(*) from outbox_events where event_type = 'BOOKING_UPDATED' and status = 'pending';")" == "1" ]]

  run_worker_once "$RESULTS_DIR/flow-02-worker-once.txt"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-update-outbox-after.txt"

  [[ "$(db_scalar "select count(*) from outbox_events where event_type = 'BOOKING_UPDATED' and status = 'processed';")" == "1" ]]
  [[ "$(db_scalar "select count(*) from email_deliveries;")" == "2" ]]
}

scenario_flow_03() {
  reset_domain_tables
  local room_id
  local booking_id

  room_id="$(create_room "Sala flow 03" "$RESULTS_DIR/flow-03-room.txt")"
  booking_id="$(create_booking "$room_id" "FLOW-03 create" "2026-04-16T13:30:00Z" "2026-04-16T14:30:00Z" '["ana@empresa.com"]' "$RESULTS_DIR/flow-03-booking-create.txt")"
  run_worker_once "$RESULTS_DIR/flow-03-worker-pre-cancel.txt"

  cancel_booking "$booking_id" "$RESULTS_DIR/flow-03-booking-cancel.txt"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-cancel-outbox-before.txt"
  [[ "$(db_scalar "select count(*) from outbox_events where event_type = 'BOOKING_CANCELED' and status = 'pending';")" == "1" ]]

  run_worker_once "$RESULTS_DIR/flow-03-worker-once.txt"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-cancel-outbox-after.txt"

  [[ "$(db_scalar "select count(*) from outbox_events where event_type = 'BOOKING_CANCELED' and status = 'processed';")" == "1" ]]
  [[ "$(db_scalar "select count(*) from email_deliveries;")" == "2" ]]
}

scenario_flow_04() {
  reset_domain_tables
  local room_id

  room_id="$(create_room "Sala flow 04" "$RESULTS_DIR/flow-04-room.txt")"
  create_booking "$room_id" "FLOW-04 base" "2026-04-16T15:00:00Z" "2026-04-16T16:00:00Z" '["ana@empresa.com"]' "$RESULTS_DIR/flow-04-booking-base.txt" >/dev/null

  local overlap_payload
  overlap_payload="$(cat <<JSON
{"title":"FLOW-04 overlap","room_id":"$room_id","start_at":"2026-04-16T15:30:00Z","end_at":"2026-04-16T16:30:00Z","participants":["ana@empresa.com"]}
JSON
)"
  local status
  status="$(run_http_request "POST" "/bookings" "$RESULTS_DIR/conflict-response.txt" "$overlap_payload" "$ACCESS_TOKEN")"
  [[ "$status" == "409" ]]
  assert_json "${RESULTS_DIR}/conflict-response.body.json" '
assert payload["detail"]["code"] == "BOOKING_CONFLICT"
assert "room_id" in payload["detail"]["details"]
'
  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-conflict-outbox-state.txt"
  [[ "$(db_scalar "select count(*) from outbox_events;")" == "1" ]]
}

scenario_flow_05() {
  reset_domain_tables
  local room_id

  room_id="$(create_room "Sala flow 05" "$RESULTS_DIR/flow-05-room.txt")"
  create_booking "$room_id" "FLOW-05 first" "2026-04-16T17:00:00Z" "2026-04-16T18:00:00Z" '["ana@empresa.com"]' "$RESULTS_DIR/flow-05-booking-first.txt" >/dev/null
  local adjacent_id
  adjacent_id="$(create_booking "$room_id" "FLOW-05 adjacent" "2026-04-16T18:00:00Z" "2026-04-16T19:00:00Z" '["ana@empresa.com","bruno@empresa.com"]' "$RESULTS_DIR/adjacent-response.txt")"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-adjacent-outbox-before.txt"
  [[ "$(db_scalar "select count(*) from outbox_events where status = 'pending';")" == "2" ]]

  run_worker_once "$RESULTS_DIR/flow-05-worker-once.txt"

  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-adjacent-outbox-after.txt"
  [[ "$(db_scalar "select count(*) from outbox_events where status = 'processed';")" == "2" ]]
  [[ "$(db_scalar "select count(*) from email_deliveries;")" == "2" ]]
  [[ -n "$adjacent_id" ]]
}

scenario_flow_06() {
  reset_domain_tables
  local room_id

  room_id="$(create_room "Sala flow 06" "$RESULTS_DIR/flow-06-room.txt")"
  create_booking "$room_id" "FLOW-06 retry" "2026-04-16T19:30:00Z" "2026-04-16T20:30:00Z" '["ana@empresa.com"]' "$RESULTS_DIR/flow-06-booking-create.txt" >/dev/null

  db_query_to_file "select event_type, status, attempts, available_at, processed_at from outbox_events order by created_at;" "$RESULTS_DIR/flow-06-outbox-before.txt"

  run_worker_once "$RESULTS_DIR/flow-06-worker-once.txt" -e MAIL_HOST=127.0.0.1 -e MAIL_PORT=1

  db_query_to_file "select event_type, status, attempts, available_at, last_error is not null as has_error from outbox_events order by created_at;" "$RESULTS_DIR/flow-retry-state.txt"

  [[ "$(db_scalar "select count(*) from outbox_events where status = 'pending' and attempts = 1;")" == "1" ]]
  [[ "$(db_scalar "select count(*) from outbox_events where last_error is not null;")" == "1" ]]
  [[ "$(db_scalar "select count(*) from email_deliveries;")" == "0" ]]
}

scenario_flow_07() {
  reset_domain_tables
  local room_id

  room_id="$(create_room "Sala flow 07" "$RESULTS_DIR/flow-07-room.txt")"
  create_booking "$room_id" "FLOW-07 dedupe" "2026-04-16T21:00:00Z" "2026-04-16T22:00:00Z" '["ana@empresa.com"]' "$RESULTS_DIR/flow-07-booking-create.txt" >/dev/null

  run_worker_once "$RESULTS_DIR/flow-07-worker-first.txt"
  db_query_to_file "update outbox_events set status = 'pending', processed_at = null;" "$RESULTS_DIR/flow-07-reset-event.txt"
  run_worker_once "$RESULTS_DIR/flow-07-worker-second.txt"
  db_query_to_file "select event_type, status, attempts, processed_at from outbox_events order by created_at; select count(*) as deliveries from email_deliveries;" "$RESULTS_DIR/flow-dedupe-state.txt"

  [[ "$(db_scalar "select count(*) from email_deliveries;")" == "1" ]]
  [[ "$(db_scalar "select count(*) from outbox_events where status = 'processed';")" == "1" ]]
}

log "Results will be written to $RESULTS_DIR"

(
  cd "$REPO_ROOT"
  docker compose up -d --build postgres mailpit backend
)

wait_for_backend

(
  cd "$REPO_ROOT"
  docker compose exec -T backend sh -lc 'cd /app && alembic upgrade head && alembic current'
) >"$RESULTS_DIR/alembic-current.txt"

(
  cd "$REPO_ROOT"
  docker compose exec -T backend python -m app.seed
) >"$RESULTS_DIR/seed-user.txt"

(
  cd "$REPO_ROOT"
  docker compose exec -T backend sh -lc 'cd /app && pytest -q tests/integration/test_auth_rooms.py tests/integration/test_bookings_core.py tests/integration/test_worker.py'
) >"$RESULTS_DIR/pytest-output.txt"

login_seed_user

run_scenario "FLOW-01" scenario_flow_01
run_scenario "FLOW-02" scenario_flow_02
run_scenario "FLOW-03" scenario_flow_03
run_scenario "FLOW-04" scenario_flow_04
run_scenario "FLOW-05" scenario_flow_05
run_scenario "FLOW-06" scenario_flow_06
run_scenario "FLOW-07" scenario_flow_07
