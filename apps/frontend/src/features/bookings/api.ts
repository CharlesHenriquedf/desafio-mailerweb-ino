import { localInputToIsoWithTimezone } from "../../shared/lib/date";
import { apiClient } from "../../shared/lib/http/api-client";
import type { Room } from "../rooms/api";

export type BookingStatus = "active" | "canceled";

export type Booking = {
  canceledAt: string | null;
  createdAt?: string;
  endAt: string;
  id: string;
  participants: string[];
  roomId: string;
  roomName: string | null;
  startAt: string;
  status: BookingStatus;
  title: string;
  updatedAt?: string;
  userId: string;
};

export type BookingDraft = {
  endAtLocal: string;
  participantsText: string;
  roomId: string;
  startAtLocal: string;
  title: string;
};

type RawBookingPayload = {
  canceled_at?: string | null;
  created_at?: string;
  end_at: string;
  id: string;
  participants: string[];
  room?: {
    id: string;
    name?: string;
  };
  room_id: string;
  room_name?: string | null;
  start_at: string;
  status: string;
  title: string;
  updated_at?: string;
  user_id: string;
};

// emails unicos
export function normalizeParticipantsText(value: string) {
  const seen = new Set<string>();

  return value
    .split(/[\n,]+/)
    .map((email) => email.trim().toLowerCase())
    .filter((email) => {
      if (!email || seen.has(email)) {
        return false;
      }

      seen.add(email);
      return true;
    });
}

function normalizeBooking(payload: RawBookingPayload): Booking {
  return {
    canceledAt: payload.canceled_at ?? null,
    createdAt: payload.created_at,
    endAt: payload.end_at,
    id: String(payload.id),
    participants: Array.isArray(payload.participants) ? payload.participants.map(String) : [],
    roomId: String(payload.room_id),
    roomName:
      typeof payload.room_name === "string"
        ? payload.room_name
        : payload.room && typeof payload.room.name === "string"
          ? payload.room.name
          : null,
    startAt: payload.start_at,
    status: payload.status === "canceled" ? "canceled" : "active",
    title: String(payload.title),
    updatedAt: payload.updated_at,
    userId: String(payload.user_id),
  };
}

// datas com fuso
function toBookingWriteRequest(draft: BookingDraft) {
  return {
    end_at: localInputToIsoWithTimezone(draft.endAtLocal),
    participants: normalizeParticipantsText(draft.participantsText),
    room_id: draft.roomId,
    start_at: localInputToIsoWithTimezone(draft.startAtLocal),
    title: draft.title.trim(),
  };
}

// nomes das salas
export function hydrateBookingRoomNames(bookings: Booking[], rooms: Room[]) {
  const roomNames = new Map(rooms.map((room) => [room.id, room.name]));

  return bookings.map((booking) =>
    booking.roomName
      ? booking
      : {
          ...booking,
          roomName: roomNames.get(booking.roomId) ?? null,
        },
  );
}

export function listBookings(token: string) {
  return apiClient
    .get<RawBookingPayload[]>("/bookings", {
      authenticated: true,
      token,
    })
    .then((payload) => payload.map(normalizeBooking));
}

export function getBooking(token: string, bookingId: string) {
  return apiClient
    .get<RawBookingPayload>(`/bookings/${bookingId}`, {
      authenticated: true,
      token,
    })
    .then(normalizeBooking);
}

export function createBooking(token: string, draft: BookingDraft) {
  return apiClient
    .post<RawBookingPayload>("/bookings", {
      authenticated: true,
      body: toBookingWriteRequest(draft),
      token,
    })
    .then(normalizeBooking);
}

export function updateBooking(token: string, bookingId: string, draft: BookingDraft) {
  return apiClient
    .put<RawBookingPayload>(`/bookings/${bookingId}`, {
      authenticated: true,
      body: toBookingWriteRequest(draft),
      token,
    })
    .then(normalizeBooking);
}

export function cancelBooking(token: string, bookingId: string) {
  return apiClient.post<{
    canceled_at: string | null;
    id: string;
    status: BookingStatus;
  }>(`/bookings/${bookingId}/cancel`, {
    authenticated: true,
    token,
  });
}
