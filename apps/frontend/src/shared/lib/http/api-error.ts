function parseDetail(detail: unknown, status: number) {
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === "string") {
          return item;
        }

        if (item && typeof item === "object" && "msg" in item && typeof item.msg === "string") {
          return item.msg;
        }

        return null;
      })
      .filter(Boolean);

    if (messages.length > 0) {
      return messages.join(" ");
    }
  }

  return `Request failed with status ${status}.`;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  detail: string;
  payload: unknown;

  constructor(status: number, payload: unknown) {
    const detail =
      payload && typeof payload === "object" && "detail" in payload
        ? parseDetail(payload.detail, status)
        : `Request failed with status ${status}.`;
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
    this.detail = detail;
    this.code =
      payload && typeof payload === "object" && "code" in payload && typeof payload.code === "string"
        ? payload.code
        : undefined;
  }
}
