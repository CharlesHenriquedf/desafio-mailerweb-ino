import { expect, test, type Page } from "@playwright/test";

import {
  apiLogin,
  createBooking,
  createRoom,
  expectedIsoFromLocalInput,
  findBookingByTitle,
  injectSession,
  uniqueLabel,
} from "./support/backend";
import { apiRoute, delayApiResponse, fulfillApiError, setDateTimeValue } from "./support/browser";

const forbiddenBookingCopy = ["Backend real", "Contract-safe", "Timezone-ready", "Contrato real", "Room ID"];

function bookingCard(page: Page, title: string) {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: title }) })
    .first();
}

async function expectNoInternalCopy(page: Page) {
  for (const text of forbiddenBookingCopy) {
    await expect(page.getByText(text, { exact: false })).toHaveCount(0);
  }
}

async function relativeLocalInput(page: Page, minutesFromNow: number) {
  return page.evaluate((minutesOffset) => {
    const date = new Date();
    date.setMinutes(date.getMinutes() + minutesOffset);
    date.setSeconds(0, 0);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");

    return `${year}-${month}-${day}T${hours}:${minutes}`;
  }, minutesFromNow);
}

test("PH11-E2E-06 shows bookings loading and renders the bookings list from the real backend", async ({
  page,
  request,
}) => {
  const session = await apiLogin(request);
  const room = await createRoom(request, session, {
    name: uniqueLabel("PH11 Bookings Room"),
  });
  const booking = await createBooking(request, session, {
    endAt: "2026-04-20T16:00:00Z",
    participants: ["phase11-list@example.com"],
    roomId: room.id,
    startAt: "2026-04-20T15:00:00Z",
    title: uniqueLabel("PH11 Bookings List"),
  });

  await injectSession(page, session);
  await delayApiResponse(page, "/bookings", { method: "GET" });

  await page.goto("/bookings");

  await expect(page.getByRole("heading", { name: "Carregando reservas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: booking.title })).toBeVisible();
  await expect(bookingCard(page, booking.title).getByText("Ativa", { exact: true })).toBeVisible();
  await expect(bookingCard(page, booking.title).getByRole("button", { name: "Editar" })).toBeVisible();
  await expect(bookingCard(page, booking.title).getByRole("button", { name: "Cancelar" })).toBeVisible();
  await expect(bookingCard(page, booking.title).getByText(`Sala: ${room.name}`)).toBeVisible();
  await expectNoInternalCopy(page);
});

test("PH11-E2E-07 shows the bookings generic error state when the list route fails", async ({
  page,
  request,
}) => {
  const session = await apiLogin(request);

  await injectSession(page, session);
  await fulfillApiError(page, "/bookings", "Reservas indisponiveis agora.", { method: "GET" });

  await page.goto("/bookings");

  await expect(page.getByRole("heading", { name: "Não foi possível carregar as reservas" })).toBeVisible();
  await expect(page.getByText("Tente novamente")).toBeVisible();
  await expect(page.getByText("Reservas indisponiveis agora.")).toBeVisible();
});

test("PH11-E2E-08 @smoke creates, edits and cancels a booking with visible success feedback and keeps rooms working", async ({
  page,
  request,
}) => {
  const session = await apiLogin(request);
  const room = await createRoom(request, session, {
    capacity: 14,
    name: uniqueLabel("PH11 Flow Room"),
  });
  const createTitle = uniqueLabel("PH11 Create Booking");
  const editTitle = uniqueLabel("PH11 Edited Booking");
  const createStart = "2026-04-21T10:00";
  const createEnd = "2026-04-21T11:00";
  const editStart = "2026-04-21T10:15";
  const editEnd = "2026-04-21T11:15";
  const createExpectedStart = await expectedIsoFromLocalInput(page, createStart);
  const createExpectedEnd = await expectedIsoFromLocalInput(page, createEnd);
  const editExpectedStart = await expectedIsoFromLocalInput(page, editStart);
  const editExpectedEnd = await expectedIsoFromLocalInput(page, editEnd);

  await injectSession(page, session);
  await delayApiResponse(page, "/rooms", { method: "GET" });

  await page.goto("/bookings/new");

  await expect(page.getByRole("heading", { name: "Carregando formulário" })).toBeVisible();

  await page.getByLabel("Título da reserva").fill(createTitle);
  await page.getByLabel("Sala").selectOption({ label: `${room.name} - ${room.capacity} lugares` });
  await setDateTimeValue(page.getByLabel("Início"), createStart);
  await setDateTimeValue(page.getByLabel("Término"), createEnd);
  await page.getByLabel("Participantes").fill("ana@example.com,\n BIA@example.com ,\n carol@example.com, ana@example.com");
  await page.getByRole("button", { name: "Criar reserva" }).click();

  await expect(page).toHaveURL(/\/bookings\?notice=created$/);
  await expect(page.getByText("Reserva criada com sucesso.")).toBeVisible();
  await expect(page.getByRole("heading", { name: createTitle })).toBeVisible();
  await expectNoInternalCopy(page);

  const createdBooking = await findBookingByTitle(request, session, createTitle);
  expect(createdBooking.participants).toEqual(["ana@example.com", "bia@example.com", "carol@example.com"]);
  expect(new Date(createdBooking.start_at).toISOString()).toBe(createExpectedStart);
  expect(new Date(createdBooking.end_at).toISOString()).toBe(createExpectedEnd);

  await bookingCard(page, createTitle).getByRole("button", { name: "Editar" }).click();
  await expect(page).toHaveURL(/\/bookings\/.*\/edit$/);

  await expectNoInternalCopy(page);
  await page.getByLabel("Título da reserva").fill(editTitle);
  await setDateTimeValue(page.getByLabel("Início"), editStart);
  await setDateTimeValue(page.getByLabel("Término"), editEnd);
  await page.getByLabel("Participantes").fill("bia@example.com\ncarol@example.com,\n BIA@example.com");
  await page.getByRole("button", { name: "Salvar alterações" }).click();

  await expect(page).toHaveURL(/\/bookings\?notice=updated$/);
  await expect(page.getByText("Reserva atualizada com sucesso.")).toBeVisible();
  await expect(page.getByRole("heading", { name: editTitle })).toBeVisible();

  const updatedBooking = await findBookingByTitle(request, session, editTitle);
  expect(updatedBooking.participants).toEqual(["bia@example.com", "carol@example.com"]);
  expect(new Date(updatedBooking.start_at).toISOString()).toBe(editExpectedStart);
  expect(new Date(updatedBooking.end_at).toISOString()).toBe(editExpectedEnd);

  await bookingCard(page, editTitle).getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("heading", { name: "Cancelar reserva" })).toBeVisible();
  await page.getByRole("button", { name: "Confirmar cancelamento" }).click();

  await expect(page).toHaveURL(/\/bookings\?notice=canceled$/);
  await expect(page.getByText("Reserva cancelada com sucesso.")).toBeVisible();
  await expect(bookingCard(page, editTitle).getByText("Cancelada", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Salas" }).click();
  await expect(page).toHaveURL(/\/rooms$/);
  await expect(page.getByRole("heading", { name: room.name })).toBeVisible();
});

test("PH11-E2E-09 @smoke keeps 409 BOOKING_CONFLICT inline on the form without redirect", async ({
  page,
  request,
}) => {
  const session = await apiLogin(request);
  const room = await createRoom(request, session, {
    name: uniqueLabel("PH11 Conflict Room"),
  });
  const conflictTitle = uniqueLabel("PH11 Conflict Booking");

  await createBooking(request, session, {
    endAt: "2026-04-22T15:00:00Z",
    participants: ["existing@example.com"],
    roomId: room.id,
    startAt: "2026-04-22T14:00:00Z",
    title: uniqueLabel("PH11 Existing Booking"),
  });

  await injectSession(page, session);

  await page.goto("/bookings/new");

  await page.getByLabel("Título da reserva").fill(conflictTitle);
  await page.getByLabel("Sala").selectOption({ label: `${room.name} - ${room.capacity} lugares` });
  await setDateTimeValue(page.getByLabel("Início"), "2026-04-22T11:30");
  await setDateTimeValue(page.getByLabel("Término"), "2026-04-22T12:30");
  await page.getByLabel("Participantes").fill("ops@example.com");
  await page.getByRole("button", { name: "Criar reserva" }).click();

  await expect(page).toHaveURL(/\/bookings\/new$/);
  await expect(page.getByText("Horário indisponível")).toBeVisible();
  await expect(page.getByText("Já existe uma reserva nesta sala para esse horário.")).toBeVisible();
  await expect(page.getByLabel("Título da reserva")).toHaveValue(conflictTitle);
  await expect(page.getByLabel("Sala")).toHaveValue(room.id);
  await expect(page.getByLabel("Participantes")).toHaveValue("ops@example.com");
});

test("PH11-E2E-10 shows a visible 404 state when editing a missing booking", async ({ page, request }) => {
  const session = await apiLogin(request);

  await injectSession(page, session);
  await page.goto("/bookings/00000000-0000-0000-0000-000000000000/edit");

  await expect(page.getByRole("heading", { name: "Reserva não encontrada" })).toBeVisible();
  await expect(page.getByText("A reserva que você tentou acessar não existe ou não está mais disponível.")).toBeVisible();
  await expectNoInternalCopy(page);
});

test("PH11-E2E-11 blocks past bookings in the frontend with a human validation message", async ({
  page,
  request,
}) => {
  const session = await apiLogin(request);
  const room = await createRoom(request, session, {
    name: uniqueLabel("PH11 Past Booking Room"),
  });
  const pastTitle = uniqueLabel("PH11 Past Booking");
  const pastStart = await relativeLocalInput(page, -60);
  const pastEnd = await relativeLocalInput(page, -30);
  let createAttempts = 0;

  await page.route(apiRoute("/bookings"), async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }

    createAttempts += 1;
    await route.fallback();
  });

  await injectSession(page, session);
  await page.goto("/bookings/new");

  await page.getByLabel("Título da reserva").fill(pastTitle);
  await page.getByLabel("Sala").selectOption({ label: `${room.name} - ${room.capacity} lugares` });
  await setDateTimeValue(page.getByLabel("Início"), pastStart);
  await setDateTimeValue(page.getByLabel("Término"), pastEnd);
  await page.getByLabel("Participantes").fill("ana@example.com,\nbruno@example.com");
  await page.getByRole("button", { name: "Criar reserva" }).click();

  await expect(page).toHaveURL(/\/bookings\/new$/);
  await expect(page.getByText("Escolha uma data e horário no futuro.")).toBeVisible();
  expect(createAttempts).toBe(0);
});
