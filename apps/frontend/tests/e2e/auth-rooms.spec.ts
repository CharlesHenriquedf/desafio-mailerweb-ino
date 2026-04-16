import { expect, test, type Page } from "@playwright/test";

import {
  apiLogin,
  createRoom,
  injectSession,
  seedCredentials,
  uniqueLabel,
} from "./support/backend";
import { delayApiResponse, fulfillApiError } from "./support/browser";

async function loginThroughUi(page: Page, password: string) {
  await page.getByLabel("Email").fill(seedCredentials.email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test("PH11-E2E-01 @smoke redirects protected routes and keeps invalid login visible", async ({ page }) => {
  await page.goto("/rooms");

  await expect(page).toHaveURL(/\/login\?next=%2Frooms$/);

  await loginThroughUi(page, "wrong-secret");

  await expect(page).toHaveURL(/\/login\?next=%2Frooms$/);
  await expect(page.getByText("Credenciais invalidas")).toBeVisible();
});

test("PH11-E2E-02 shows a generic login error when auth infrastructure fails", async ({ page }) => {
  await fulfillApiError(page, "/auth/login", "Infra temporariamente indisponivel.", { method: "POST" });

  await page.goto("/login");
  await loginThroughUi(page, seedCredentials.password);

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Erro ao autenticar")).toBeVisible();
  await expect(page.getByText("Infra temporariamente indisponivel.")).toBeVisible();
});

test("PH11-E2E-03 @smoke logs in through the real backend, renders rooms and clears access on logout", async ({
  page,
  request,
}) => {
  const session = await apiLogin(request);
  const room = await createRoom(request, session, {
    capacity: 8,
    name: uniqueLabel("PH11 Auth Room"),
  });

  await page.goto("/rooms");
  await expect(page).toHaveURL(/\/login\?next=%2Frooms$/);
  await loginThroughUi(page, seedCredentials.password);

  await expect(page).toHaveURL(/\/rooms$/);
  const roomCard = page.locator("section").filter({ has: page.getByRole("heading", { name: room.name }) }).first();
  await expect(roomCard.getByRole("heading", { name: room.name })).toBeVisible();
  await expect(roomCard.getByText(`${room.capacity} lugares`, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Logout" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Frooms$/);

  await page.goto("/rooms");
  await expect(page).toHaveURL(/\/login\?next=%2Frooms$/);
});

test("PH11-E2E-04 shows the rooms loading state while the real response is pending", async ({ page, request }) => {
  const session = await apiLogin(request);
  const room = await createRoom(request, session, {
    name: uniqueLabel("PH11 Loading Room"),
  });

  await injectSession(page, session);
  await delayApiResponse(page, "/rooms", { method: "GET" });

  await page.goto("/rooms");

  await expect(page.getByRole("heading", { name: "Carregando salas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: room.name })).toBeVisible();
});

test("PH11-E2E-05 shows the rooms generic error state when the route fails", async ({ page, request }) => {
  const session = await apiLogin(request);

  await injectSession(page, session);
  await fulfillApiError(page, "/rooms", "Rooms indisponiveis agora.", { method: "GET" });

  await page.goto("/rooms");

  await expect(page.getByRole("heading", { name: "Falha ao carregar salas" })).toBeVisible();
  await expect(page.getByText("Erro generico")).toBeVisible();
  await expect(page.getByText("Rooms indisponiveis agora.")).toBeVisible();
});
