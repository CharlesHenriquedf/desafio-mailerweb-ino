compose-up:
	docker compose up -d --build

compose-down:
	docker compose down --remove-orphans

backend-dev:
	cd apps/backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

backend-migrate:
	cd apps/backend && alembic upgrade head

backend-seed:
	cd apps/backend && python -m app.seed

frontend-dev:
	cd apps/frontend && npm run dev -- --host 0.0.0.0 --port 5173
