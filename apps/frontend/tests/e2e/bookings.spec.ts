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
import { delayApiResponse, fulfillApiError, setDateTimeValue } from "./support/browser";

function bookingCard(page: Page, title: string) {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: title }) })
    .first();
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
});

test("PH11-E2E-07 shows the bookings generic error state when the list route fails", async ({
  page,
  request,
}) => {
  const session = await apiLogin(request);

  await injectSession(page, session);
  await fulfillApiError(page, "/bookings", "Reservas indisponiveis agora.", { method: "GET" });

  await page.goto("/bookings");

  await expect(page.getByRole("heading", { name: "Falha ao carregar reservas" })).toBeVisible();
  await expect(page.getByText("Erro generico")).toBeVisible();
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

  await expect(page.getByRole("heading", { name: "Carregando formulario" })).toBeVisible();

  await page.getByLabel("Titulo da reserva").fill(createTitle);
  await page.getByLabel("Sala").selectOption({ label: `${room.name} - ${room.capacity} lugares` });
  await setDateTimeValue(page.getByLabel("Inicio"), createStart);
  await setDateTimeValue(page.getByLabel("Termino"), createEnd);
  await page.getByLabel("Participantes").fill("ana@example.com, BIA@example.com, ana@example.com");
  await page.getByRole("button", { name: "Criar reserva" }).click();

  await expect(page).toHaveURL(/\/bookings\?notice=created$/);
  await expect(page.getByText("Reserva criada com sucesso.")).toBeVisible();
  await expect(page.getByRole("heading", { name: createTitle })).toBeVisible();

  const createdBooking = await findBookingByTitle(request, session, createTitle);
  expect(createdBooking.participants).toEqual(["ana@example.com", "bia@example.com"]);
  expect(new Date(createdBooking.start_at).toISOString()).toBe(createExpectedStart);
  expect(new Date(createdBooking.end_at).toISOString()).toBe(createExpectedEnd);

  await bookingCard(page, createTitle).getByRole("button", { name: "Editar" }).click();
  await expect(page).toHaveURL(/\/bookings\/.*\/edit$/);

  await page.getByLabel("Titulo da reserva").fill(editTitle);
  await setDateTimeValue(page.getByLabel("Inicio"), editStart);
  await setDateTimeValue(page.getByLabel("Termino"), editEnd);
  await page.getByLabel("Participantes").fill("bia@example.com, carol@example.com, BIA@example.com");
  await page.getByRole("button", { name: "Salvar alteracoes" }).click();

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
  await expect(bookingCard(page, editTitle).getByText("Cancelada")).toBeVisible();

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

  await page.getByLabel("Titulo da reserva").fill(conflictTitle);
  await page.getByLabel("Sala").selectOption({ label: `${room.name} - ${room.capacity} lugares` });
  await setDateTimeValue(page.getByLabel("Inicio"), "2026-04-22T11:30");
  await setDateTimeValue(page.getByLabel("Termino"), "2026-04-22T12:30");
  await page.getByLabel("Participantes").fill("ops@example.com");
  await page.getByRole("button", { name: "Criar reserva" }).click();

  await expect(page).toHaveURL(/\/bookings\/new$/);
  await expect(page.getByText("Conflito de agenda")).toBeVisible();
  await expect(page.getByText("Ja existe uma reserva ativa nesta sala para o intervalo informado.")).toBeVisible();
  await expect(page.getByLabel("Titulo da reserva")).toHaveValue(conflictTitle);
  await expect(page.getByLabel("Sala")).toHaveValue(room.id);
  await expect(page.getByLabel("Participantes")).toHaveValue("ops@example.com");
});

test("PH11-E2E-10 shows a visible 404 state when editing a missing booking", async ({ page, request }) => {
  const session = await apiLogin(request);

  await injectSession(page, session);
  await page.goto("/bookings/00000000-0000-0000-0000-000000000000/edit");

  await expect(page.getByRole("heading", { name: "Reserva nao encontrada" })).toBeVisible();
  await expect(page.getByText("A reserva solicitada nao foi encontrada no backend real.")).toBeVisible();
});
