import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import type { Room } from "../../rooms/api";
import type { BookingDraft } from "../api";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { SelectField } from "../../../shared/ui/SelectField";
import { TextAreaField } from "../../../shared/ui/TextAreaField";
import { TextField } from "../../../shared/ui/TextField";

const bookingFormSchema = z
  .object({
    endAtLocal: z.string().min(1, "Informe o termino."),
    participantsText: z
      .string()
      .min(1, "Informe pelo menos um participante.")
      .refine(
        (value) => value.split(",").some((item) => item.trim().length > 0),
        "Informe pelo menos um participante.",
      ),
    roomId: z.string().min(1, "Selecione uma sala."),
    startAtLocal: z.string().min(1, "Informe o inicio."),
    title: z.string().trim().min(1, "Informe um titulo."),
  })
  .superRefine((values, context) => {
    if (values.startAtLocal && values.endAtLocal && values.startAtLocal >= values.endAtLocal) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "O termino precisa ser posterior ao inicio.",
        path: ["endAtLocal"],
      });
    }
  });

type BookingFormValues = z.infer<typeof bookingFormSchema>;

type BookingFormProps = {
  conflictMessage?: string | null;
  defaultValues?: Partial<BookingFormValues>;
  isReadOnly?: boolean;
  isSubmitting: boolean;
  mode: "create" | "edit";
  onCancel: () => void;
  onSubmit: (payload: BookingDraft) => Promise<void>;
  rooms: Room[];
  serverError?: string | null;
};

const emptyValues: BookingFormValues = {
  endAtLocal: "",
  participantsText: "",
  roomId: "",
  startAtLocal: "",
  title: "",
};

export function BookingForm({
  conflictMessage,
  defaultValues,
  isReadOnly = false,
  isSubmitting,
  mode,
  onCancel,
  onSubmit,
  rooms,
  serverError,
}: BookingFormProps) {
  const {
    formState: { errors },
    handleSubmit,
    register,
    reset,
  } = useForm<BookingFormValues>({
    defaultValues: { ...emptyValues, ...defaultValues },
    resolver: zodResolver(bookingFormSchema),
  });

  useEffect(() => {
    reset({ ...emptyValues, ...defaultValues });
  }, [defaultValues, reset]);

  const isDisabled = isSubmitting || isReadOnly;

  return (
    <form
      className="space-y-5"
      onSubmit={handleSubmit(async (values) => {
        await onSubmit({
          endAtLocal: values.endAtLocal,
          participantsText: values.participantsText,
          roomId: values.roomId,
          startAtLocal: values.startAtLocal,
          title: values.title.trim(),
        });
      })}
    >
      {conflictMessage ? (
        <Banner title="Conflito de agenda" tone="error">
          {conflictMessage}
        </Banner>
      ) : null}

      {serverError ? (
        <Banner title="Falha ao salvar" tone="warning">
          {serverError}
        </Banner>
      ) : null}

      {isReadOnly ? (
        <Banner title="Reserva cancelada" tone="warning">
          Reservas canceladas continuam visiveis, mas nao aceitam novas alteracoes.
        </Banner>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <TextField
          label="Titulo da reserva"
          placeholder="Revisao semanal de produto"
          error={errors.title?.message}
          disabled={isDisabled}
          {...register("title")}
        />

        <SelectField
          label="Sala"
          error={errors.roomId?.message}
          disabled={isDisabled}
          options={[
            { label: "Selecione uma sala", value: "" },
            ...rooms.map((room) => ({
              label: `${room.name} - ${room.capacity} lugares`,
              value: room.id,
            })),
          ]}
          {...register("roomId")}
        />

        <TextField
          label="Inicio"
          type="datetime-local"
          error={errors.startAtLocal?.message}
          disabled={isDisabled}
          {...register("startAtLocal")}
        />

        <TextField
          label="Termino"
          type="datetime-local"
          error={errors.endAtLocal?.message}
          disabled={isDisabled}
          {...register("endAtLocal")}
        />
      </div>

      <TextAreaField
        label="Participantes"
        hint="Separe emails por virgula. O payload final envia lowercase sem duplicatas."
        placeholder="ana@mailerweb.com, paulo@mailerweb.com"
        error={errors.participantsText?.message}
        disabled={isDisabled}
        {...register("participantsText")}
      />

      <div className="grid gap-4 rounded-card border border-surface-border bg-surface-soft/80 p-4 text-sm text-surface-muted dark:border-night-border dark:bg-night-soft/80 dark:text-night-muted lg:grid-cols-3">
        <div>
          <p className="font-semibold text-surface-text dark:text-night-text">Contract-safe</p>
          <p>O formulario envia apenas titulo, room_id, datas e participantes.</p>
        </div>
        <div>
          <p className="font-semibold text-surface-text dark:text-night-text">Create e edit</p>
          <p>Os dois fluxos compartilham a mesma base para reduzir drift entre rotas.</p>
        </div>
        <div>
          <p className="font-semibold text-surface-text dark:text-night-text">Timezone-ready</p>
          <p>Campos datetime-local sao convertidos para ISO 8601 com timezone antes do submit.</p>
        </div>
      </div>

      <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Voltar
        </Button>
        <Button type="submit" disabled={isDisabled}>
          {isReadOnly
            ? "Reserva cancelada"
            : isSubmitting
              ? "Salvando..."
              : mode === "create"
                ? "Criar reserva"
                : "Salvar alteracoes"}
        </Button>
      </div>
    </form>
  );
}
