function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function toLocalInputValue(date: Date) {
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function formatDateTimeRange(startAt: string, endAt: string) {
  const start = new Date(startAt);
  const end = new Date(endAt);
  const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
  });
  const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return `${dateFormatter.format(start)} · ${timeFormatter.format(start)} - ${timeFormatter.format(end)}`;
}

export function formatParticipants(participants: string[]) {
  if (participants.length === 0) {
    return "Sem participantes";
  }

  if (participants.length === 1) {
    return participants[0];
  }

  return `${participants[0]} +${participants.length - 1}`;
}

export function isoToLocalInputValue(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return toLocalInputValue(date);
}

export function localInputToIsoWithTimezone(localValue: string) {
  const [datePart, timePart] = localValue.split("T");

  if (!datePart || !timePart) {
    return localValue;
  }

  const [year, month, day] = datePart.split("-").map(Number);
  const [hours, minutes] = timePart.split(":").map(Number);
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);

  const timezoneOffsetMinutes = -date.getTimezoneOffset();
  const sign = timezoneOffsetMinutes >= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(timezoneOffsetMinutes);
  const offsetHours = String(Math.floor(absoluteOffset / 60)).padStart(2, "0");
  const offsetMinutes = String(absoluteOffset % 60).padStart(2, "0");

  return `${datePart}T${timePart}:00${sign}${offsetHours}:${offsetMinutes}`;
}

export function parseLocalInputValue(value: string) {
  const [datePart, timePart] = value.split("T");

  if (!datePart || !timePart) {
    return null;
  }

  const [year, month, day] = datePart.split("-").map(Number);
  const [hours, minutes] = timePart.split(":").map(Number);
  const hasInvalidNumbers = [year, month, day, hours, minutes].some((part) => !Number.isFinite(part));

  if (hasInvalidNumbers) {
    return null;
  }

  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

export function getNextLocalInputValue(now = new Date()) {
  const next = new Date(now);

  if (next.getSeconds() > 0 || next.getMilliseconds() > 0) {
    next.setMinutes(next.getMinutes() + 1);
  }

  next.setSeconds(0, 0);

  return toLocalInputValue(next);
}

export function isLocalInputInPast(value: string, now = new Date()) {
  const parsedValue = parseLocalInputValue(value);

  if (!parsedValue) {
    return false;
  }

  return parsedValue.getTime() < now.getTime();
}
