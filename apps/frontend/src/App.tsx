import { useEffect, useState } from "react";

import { AppShell } from "./app/AppShell";

type HealthState = {
  status: "idle" | "ok" | "error";
  detail: string;
};

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

export default function App() {
  const [health, setHealth] = useState<HealthState>({
    status: "idle",
    detail: "Waiting for backend check.",
  });

  useEffect(() => {
    const controller = new AbortController();

    async function loadHealth() {
      try {
        const response = await fetch(`${apiBaseUrl}/health`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = (await response.json()) as { status?: string };
        setHealth({
          status: "ok",
          detail: payload.status === "ok" ? "Backend health endpoint responded." : "Unexpected response payload.",
        });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setHealth({
          status: "error",
          detail: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    void loadHealth();

    return () => controller.abort();
  }, []);

  return <AppShell apiBaseUrl={apiBaseUrl} health={health} />;
}
