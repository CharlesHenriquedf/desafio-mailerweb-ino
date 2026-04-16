import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import type { Room } from "../../rooms/api";
import { getNextLocalInputValue, isLocalInputInPast, parseLocalInputValue } from "../../../shared/lib/date";
import type { BookingDraft } from "../api";
import { normalizeParticipantsText } from "../api";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { SelectField } from "../../../shared/ui/SelectField";
import { TextAreaField } from "../../../shared/ui/TextAreaField";
import { TextField } from "../../../shared/ui/TextField";

const participantEmailSchema = z.string().email();

const bookingFormSchema = z
  .object({
    endAtLocal: z.string().min(1, "Informe o término."),
    participantsText: z.string().min(1, "Informe pelo menos um participante."),
    roomId: z.string().min(1, "Selecione uma sala."),
    startAtLocal: z.string().min(1, "Informe o início."),
    title: z.string().trim().min(1, "Informe um título."),
  })
  // validacoes extras
  .superRefine((values, context) => {
    const participants = normalizeParticipantsText(values.participantsText);
    const startAt = parseLocalInputValue(values.startAtLocal);
    const endAt = parseLocalInputValue(values.endAtLocal);

    if (participants.length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe pelo menos um participante.",
        path: ["participantsText"],
      });
    }

    if (participants.some((email) => !participantEmailSchema.safeParse(email).success)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe um ou mais e-mails válidos.",
        path: ["participantsText"],
      });
    }

    if (values.startAtLocal && isLocalInputInPast(values.startAtLocal)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Escolha uma data e horário no futuro.",
        path: ["startAtLocal"],
      });
    }

    if (startAt && endAt && endAt.getTime() <= startAt.getTime()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "O horário de término deve ser posterior ao horário de início.",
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
    watch,
  } = useForm<BookingFormValues>({
    defaultValues: { ...emptyValues, ...defaultValues },
    resolver: zodResolver(bookingFormSchema),
  });

  const startAtLocal = watch("startAtLocal");
  const minimumStartAt = getNextLocalInputValue();
  // sync dos defaults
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
      {/* conflito visivel */}
      {conflictMessage ? (
        <Banner title="Horário indisponível" tone="error">
          {conflictMessage}
        </Banner>
      ) : null}

      {serverError ? (
        <Banner title="Não foi possível salvar a reserva" tone="warning">
          {serverError}
        </Banner>
      ) : null}

      {isReadOnly ? (
        <Banner title="Reserva cancelada" tone="warning">
          Esta reserva foi cancelada e não pode mais ser alterada.
        </Banner>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <TextField
          label="Título da reserva"
          placeholder="Revisão semanal de produto"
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
          label="Início"
          type="datetime-local"
          error={errors.startAtLocal?.message}
          disabled={isDisabled}
          hint="Escolha uma data e horário no futuro."
          min={minimumStartAt}
          {...register("startAtLocal")}
        />

        <TextField
          label="Término"
          type="datetime-local"
          error={errors.endAtLocal?.message}
          disabled={isDisabled}
          min={startAtLocal || minimumStartAt}
          {...register("endAtLocal")}
        />
      </div>

      <TextAreaField
        label="Participantes"
        hint="Informe um ou mais e-mails. Você pode separar por vírgula ou escrever um por linha."
        placeholder={"ana@mailerweb.com,\npaulo@mailerweb.com"}
        error={errors.participantsText?.message}
        disabled={isDisabled}
        {...register("participantsText")}
      />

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
                : "Salvar alterações"}
        </Button>
      </div>
    </form>
  );
}
