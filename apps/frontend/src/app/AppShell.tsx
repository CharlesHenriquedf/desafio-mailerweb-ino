type HealthState = {
  status: "idle" | "ok" | "error";
  detail: string;
};

type AppShellProps = {
  apiBaseUrl: string;
  health: HealthState;
};

const phaseItems = [
  "FastAPI backend bootstrap",
  "React + TypeScript + Vite frontend bootstrap",
  "PostgreSQL and Mailpit in local compose",
  "No auth, rooms or bookings yet",
];

export function AppShell({ apiBaseUrl, health }: AppShellProps) {
  return (
    <main className="layout">
      <section className="hero">
        <p className="eyebrow">Phase 05 bootstrap</p>
        <h1>MailerWeb Booking Challenge</h1>
        <p className="lead">
          The monorepo base is ready for technical implementation. This screen stays intentionally thin and only
          confirms that the frontend stack is wired and able to talk to the bootstrap API.
        </p>
      </section>

      <section className="grid">
        <article className="card">
          <h2>Current scope</h2>
          <ul>
            {phaseItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>

        <article className="card">
          <h2>Frontend status</h2>
          <p>React 18 + TypeScript + Vite</p>
          <p className="muted">Baseline page only. Business flows start in the next phase.</p>
        </article>

        <article className="card">
          <h2>Backend status</h2>
          <p>API base URL</p>
          <code>{apiBaseUrl}</code>
          <p className={`status status-${health.status}`}>{health.detail}</p>
        </article>
      </section>
    </main>
  );
}
