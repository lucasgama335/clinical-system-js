import { z } from 'zod';

const apiBase = (import.meta.env.API_URL || '/api').replace(/\/$/, '');

export const appointmentConfirmationSummarySchema = z.object({
    patientFirstName: z.string(),
    date: z.string(),
    startTime: z.string(),
    endTime: z.string(),
    professionalName: z.string(),
    departmentName: z.string().nullable(),
});

export const appointmentConfirmationStateSchema = z.object({
    state: z.enum(['pending', 'already_confirmed', 'expired', 'unavailable']),
    appointment: appointmentConfirmationSummarySchema.nullable(),
});

export const appointmentConfirmationResultSchema = z.object({
    state: z.enum(['confirmed', 'already_confirmed']),
    appointment: appointmentConfirmationSummarySchema,
});

export type AppointmentConfirmationSummary = z.infer<typeof appointmentConfirmationSummarySchema>;
export type AppointmentConfirmationState = z.infer<typeof appointmentConfirmationStateSchema>;
export type AppointmentConfirmationResult = z.infer<typeof appointmentConfirmationResultSchema>;

async function requestConfirmation(token: string, init?: RequestInit): Promise<unknown> {
    let response: Response;
    try {
        response = await fetch(
            `${apiBase}/public/appointments/confirm/${encodeURIComponent(token)}`,
            {
                ...init,
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                    ...(init?.headers ?? {}),
                },
            },
        );
    } catch {
        throw new Error('Não foi possível conectar ao servidor. Tente novamente em instantes.');
    }
    if (!response.ok) {
        let message = 'Não foi possível concluir a operação. Tente novamente.';
        try {
            const body = (await response.json()) as { message?: string };
            if (typeof body?.message === 'string' && body.message.trim()) {
                message = body.message;
            }
        } catch {
            // corpo não-JSON: mantém mensagem padrão
        }
        throw new Error(message);
    }
    return response.json();
}

export async function fetchAppointmentConfirmationState(
    token: string,
): Promise<AppointmentConfirmationState> {
    return appointmentConfirmationStateSchema.parse(await requestConfirmation(token));
}

export async function confirmAppointmentByToken(
    token: string,
): Promise<AppointmentConfirmationResult> {
    return appointmentConfirmationResultSchema.parse(
        await requestConfirmation(token, { method: 'POST', body: '{}' }),
    );
}
