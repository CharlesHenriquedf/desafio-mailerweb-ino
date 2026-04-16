import { apiClient } from "../../shared/lib/http/api-client";

export type Room = {
  id: string;
  name: string;
  capacity: number;
};

export function listRooms(token: string) {
  return apiClient.get<Room[]>("/rooms", {
    authenticated: true,
    token,
  });
}
