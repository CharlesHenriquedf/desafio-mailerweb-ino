import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";

import { useAuth } from "../../../app/auth";
import { ApiError } from "../../../shared/lib/http/api-error";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Spinner } from "../../../shared/ui/Spinner";
import { TextField } from "../../../shared/ui/TextField";

const loginSchema = z.object({
  email: z.string().email("Use um email valido."),
  password: z.string().min(1, "Informe sua senha."),
});

type LoginValues = z.infer<typeof loginSchema>;

function appendNotice(nextPath: string) {
  const url = new URL(nextPath, window.location.origin);
  url.searchParams.set("notice", "login");
  return `${url.pathname}${url.search}`;
}

export function LoginPage() {
  const { isReady, signIn, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    formState: { errors },
    handleSubmit,
    register,
  } = useForm<LoginValues>({
    defaultValues: {
      email: "",
      password: "",
    },
    resolver: zodResolver(loginSchema),
  });

  const loginMutation = useMutation({
    mutationFn: (values: LoginValues) => signIn(values.email, values.password),
    onSuccess: () => {
      const nextPath = searchParams.get("next") ?? "/rooms";
      navigate(appendNotice(nextPath), { replace: true });
    },
  });

  if (isReady && user) {
    return <Navigate replace to="/rooms" />;
  }

  const invalidCredentials =
    loginMutation.error instanceof ApiError && loginMutation.error.status === 401;
  const genericError =
    loginMutation.error instanceof ApiError && loginMutation.error.status !== 401
      ? loginMutation.error.detail
      : loginMutation.error instanceof Error && !invalidCredentials
        ? loginMutation.error.message
        : null;

  return (
    <div className="page-frame justify-center">
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <section className="space-y-5">
          <span className="hero-chip">Phase 10</span>
          <div className="space-y-4">
            <h1 className="max-w-2xl text-4xl font-extrabold tracking-tight text-surface-text dark:text-night-text sm:text-5xl">
              Entre para consultar salas e reservas do desafio.
            </h1>
            <p className="max-w-xl text-base text-surface-muted dark:text-night-muted sm:text-lg">
              O frontend auditado usa autenticacao real, rotas protegidas, rooms e o fluxo minimo de bookings sobre o
              backend validado nas fases anteriores.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card eyebrow="Auth" title="Backend real">
              <p className="text-sm text-surface-muted dark:text-night-muted">
                O login usa <code className="font-mono text-xs">POST /auth/login</code> e hidrata a sessao com{" "}
                <code className="font-mono text-xs">GET /auth/me</code>.
              </p>
            </Card>
            <Card eyebrow="Scope" title="Phase 10 fechada">
              <p className="text-sm text-surface-muted dark:text-night-muted">
                O app cobre login, rooms, listagem de bookings, formulario create/edit, cancelamento logico e conflito
                409 sem abrir escopo para worker ou telas extras.
              </p>
            </Card>
          </div>
        </section>

        <Card eyebrow="Login" title="Acessar painel protegido">
          <div className="space-y-5">
            {invalidCredentials ? (
              <Banner title="Credenciais invalidas" tone="error">
                Confira email e senha do usuario seedado antes de tentar novamente.
              </Banner>
            ) : null}

            {genericError ? (
              <Banner title="Erro ao autenticar" tone="warning">
                {genericError}
              </Banner>
            ) : null}

            <form className="space-y-4" onSubmit={handleSubmit((values) => loginMutation.mutate(values))}>
              <TextField
                label="Email"
                type="email"
                autoComplete="email"
                placeholder="planner@mailerweb.local"
                error={errors.email?.message}
                {...register("email")}
              />
              <TextField
                label="Senha"
                type="password"
                autoComplete="current-password"
                placeholder="Digite sua senha"
                error={errors.password?.message}
                {...register("password")}
              />
              <Button className="w-full" disabled={loginMutation.isPending} type="submit">
                {loginMutation.isPending ? (
                  <>
                    <Spinner />
                    Validando acesso...
                  </>
                ) : (
                  "Entrar"
                )}
              </Button>
            </form>

            <div className="rounded-card border border-surface-border bg-surface-soft/75 p-4 text-sm text-surface-muted dark:border-night-border dark:bg-night-soft/80 dark:text-night-muted">
              <p className="font-semibold text-surface-text dark:text-night-text">Ambiente local</p>
              <p className="mt-2">
                Use o usuario seedado configurado no backend. A tela exibe erro visivel para credencial invalida e
                erro generico de infraestrutura.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
