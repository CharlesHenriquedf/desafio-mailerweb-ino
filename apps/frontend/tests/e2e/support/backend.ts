import { expect, type APIRequestContext, type Page } from "@playwright/test";

const API_URL = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:8000";
const STORAGE_KEY = "mailerweb-booking-auth-session";

export const seedCredentials = {
  email: process.env.SEED_USER_EMAIL ?? "user@example.com",
  password: process.env.SEED_USER_PASSWORD ?? "secret",
};

export type AuthSession = {
  accessToken: string;
  user: {
    email: string;
    id: string;
  };
};

export type RoomRecord = {
  capacity: number;
  id: string;
  name: string;
};

export type BookingRecord = {
  canceled_at: string | null;
  end_at: string;
  id: string;
  participants: string[];
  room_id: string;
  start_at: string;
  status: "active" | "canceled";
  title: string;
};

type CreateRoomOptions = {
  capacity?: number;
  name?: string;
};

type CreateBookingOptions = {
  endAt: string;
  participants?: string[];
  roomId: string;
  startAt: string;
  title?: string;
};

function authHeaders(session: AuthSession) {
  return {
    Accept: "application/json",
    Authorization: `Bearer ${session.accessToken}`,
  };
}

function uniqueSuffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function uniqueLabel(prefix: string) {
  return `${prefix} ${uniqueSuffix()}`;
}

export async function apiLogin(
  request: APIRequestContext,
  email = seedCredentials.email,
  password = seedCredentials.password,
): Promise<AuthSession> {
  const response = await request.post(`${API_URL}/auth/login`, {
    data: {
      email,
      password,
    },
  });

  expect(response.status()).toBe(200);
  const payload = (await response.json()) as {
    access_token: string;
    user: {
      email: string;
      id: string;
    };
  };

  return {
    accessToken: String(payload.access_token),
    user: {
      email: String(payload.user.email),
      id: String(payload.user.id),
    },
  };
}

export async function createRoom(
  request: APIRequestContext,
  session: AuthSession,
  options: CreateRoomOptions = {},
): Promise<RoomRecord> {
  const response = await request.post(`${API_URL}/rooms`, {
    data: {
      capacity: options.capacity ?? 12,
      name: options.name ?? uniqueLabel("Phase11 Room"),
    },
    headers: authHeaders(session),
  });

  expect(response.status()).toBe(201);
  const payload = (await response.json()) as RoomRecord;
  return {
    capacity: Number(payload.capacity),
    id: String(payload.id),
    name: String(payload.name),
  };
}

export async function createBooking(
  request: APIRequestContext,
  session: AuthSession,
  options: CreateBookingOptions,
): Promise<BookingRecord> {
  const response = await request.post(`${API_URL}/bookings`, {
    data: {
      end_at: options.endAt,
      participants: options.participants ?? ["phase11@example.com"],
      room_id: options.roomId,
      start_at: options.startAt,
      title: options.title ?? uniqueLabel("Phase11 Booking"),
    },
    headers: authHeaders(session),
  });

  expect(response.status()).toBe(201);
  return (await response.json()) as BookingRecord;
}

export async function listBookings(request: APIRequestContext, session: AuthSession): Promise<BookingRecord[]> {
  const response = await request.get(`${API_URL}/bookings`, {
    headers: authHeaders(session),
  });

  expect(response.status()).toBe(200);
  return (await response.json()) as BookingRecord[];
}

export async function findBookingByTitle(
  request: APIRequestContext,
  session: AuthSession,
  title: string,
): Promise<BookingRecord> {
  const bookings = await listBookings(request, session);
  const booking = bookings.find((item) => item.title === title);

  expect(booking, `booking with title ${title} should exist`).toBeTruthy();
  return booking as BookingRecord;
}

export async function injectSession(page: Page, session: AuthSession) {
  await page.context().addInitScript(
    ({ nextSession, storageKey }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(nextSession));
    },
    {
      nextSession: session,
      storageKey: STORAGE_KEY,
    },
  );
}

export async function expectedIsoFromLocalInput(page: Page, value: string) {
  return page.evaluate((localValue) => new Date(localValue).toISOString(), value);
}
