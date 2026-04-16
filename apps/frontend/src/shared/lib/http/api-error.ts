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

  if (detail && typeof detail === "object") {
    if ("message" in detail && typeof detail.message === "string" && detail.message.trim()) {
      return detail.message;
    }

    if ("detail" in detail && typeof detail.detail === "string" && detail.detail.trim()) {
      return detail.detail;
    }
  }

  return `Request failed with status ${status}.`;
}

function getDetailPayload(payload: unknown) {
  if (payload && typeof payload === "object" && "detail" in payload) {
    return payload.detail;
  }

  return null;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  detail: string;
  payload: unknown;

  constructor(status: number, payload: unknown) {
    const detailPayload = getDetailPayload(payload);
    const detail = parseDetail(detailPayload ?? payload, status);
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
    this.detail = detail;
    this.code =
      detailPayload &&
      typeof detailPayload === "object" &&
      "code" in detailPayload &&
      typeof detailPayload.code === "string"
        ? detailPayload.code
        : payload && typeof payload === "object" && "code" in payload && typeof payload.code === "string"
        ? payload.code
        : undefined;
  }
}
