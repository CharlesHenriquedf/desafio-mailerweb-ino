import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";

import { useAuth } from "../../../app/auth";
import { ApiError } from "../../../shared/lib/http/api-error";
import { readUserFacingErrorMessage } from "../../../shared/lib/http/user-message";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Spinner } from "../../../shared/ui/Spinner";
import { TextField } from "../../../shared/ui/TextField";

const loginSchema = z.object({
  email: z.string().email("Use um e-mail válido."),
  password: z.string().min(1, "Informe sua senha."),
});

type LoginValues = z.infer<typeof loginSchema>;

// aviso pos-login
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

  // submit de login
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

  // estados de erro
  const invalidCredentials =
    loginMutation.error instanceof ApiError && loginMutation.error.status === 401;
  const genericError = loginMutation.error && !invalidCredentials
    ? readUserFacingErrorMessage(loginMutation.error, "Não foi possível entrar agora. Tente novamente em instantes.")
    : null;

  return (
    <div className="page-frame justify-center">
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <section className="space-y-5">
          <div className="space-y-4">
            <h1 className="max-w-2xl text-4xl font-extrabold tracking-tight text-surface-text dark:text-night-text sm:text-5xl">
              Acessar sistema
            </h1>
            <p className="max-w-xl text-base text-surface-muted dark:text-night-muted sm:text-lg">
              Entre para consultar salas e gerenciar reservas.
            </p>
          </div>
        </section>

        <Card title="Use suas credenciais">
          <div className="space-y-5">
            {invalidCredentials ? (
              <Banner title="E-mail ou senha incorretos" tone="error">
                Revise suas credenciais e tente novamente.
              </Banner>
            ) : null}

            {genericError ? (
              <Banner title="Não foi possível entrar" tone="warning">
                {genericError}
              </Banner>
            ) : null}

            <form className="space-y-4" onSubmit={handleSubmit((values) => loginMutation.mutate(values))}>
              <TextField
                label="E-mail"
                type="email"
                autoComplete="email"
                placeholder="voce@empresa.com"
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
                    Entrando...
                  </>
                ) : (
                  "Entrar"
                )}
              </Button>
            </form>

            <div className="rounded-card border border-surface-border bg-surface-soft/75 p-4 text-sm text-surface-muted dark:border-night-border dark:bg-night-soft/80 dark:text-night-muted">
              Use suas credenciais para acessar o painel.
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
