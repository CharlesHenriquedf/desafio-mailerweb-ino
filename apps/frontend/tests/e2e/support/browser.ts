import type { Locator, Page } from "@playwright/test";

const API_URL = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:8000";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function apiRoute(path: string) {
  return new RegExp(`^${escapeRegExp(API_URL)}${path}(\\?.*)?$`);
}

type RouteOptions = {
  delayMs?: number;
  method?: string;
};

export async function delayApiResponse(page: Page, path: string, options: RouteOptions = {}) {
  const delayMs = options.delayMs ?? 750;
  const routePattern = apiRoute(path);

  await page.route(routePattern, async (route) => {
    if (options.method && route.request().method() !== options.method) {
      await route.fallback();
      return;
    }

    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({ response });
  });
}

type ApiErrorOptions = {
  method?: string;
  status?: number;
};

export async function fulfillApiError(
  page: Page,
  path: string,
  message: string,
  options: ApiErrorOptions = {},
) {
  const routePattern = apiRoute(path);

  await page.route(routePattern, async (route) => {
    if (options.method && route.request().method() !== options.method) {
      await route.fallback();
      return;
    }

    await route.fulfill({
      body: JSON.stringify({ detail: message }),
      contentType: "application/json",
      status: options.status ?? 503,
    });
  });
}

export async function setDateTimeValue(locator: Locator, value: string) {
  await locator.evaluate((element, nextValue) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

    if (!setter) {
      throw new Error("input value setter not available");
    }

    setter.call(input, nextValue);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("blur", { bubbles: true }));
  }, value);
}
