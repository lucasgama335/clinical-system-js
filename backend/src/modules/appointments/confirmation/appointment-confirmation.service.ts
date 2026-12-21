import { AppError } from '@/common/exceptions/AppError';
import { env } from '@/env';
import type { AppointmentsService } from '../appointments.service';
import type { IAppointmentsRepository } from '../repositories/appointments.repository';
import { toClinicIsoDate, toClinicTimeHHmm } from '../schemas/appointments.schemas';
import { verifyAppointmentConfirmationToken } from '../shared/appointment-confirmation-token';
import type { AppointmentRecord, AppointmentStatus } from '../types/appointments.types';

export type AppointmentConfirmationPublicState = 'pending' | 'already_confirmed' | 'expired' | 'unavailable';

export interface AppointmentConfirmationSummary {
    patientFirstName: string;
    date: string;
    startTime: string;
    endTime: string;
    professionalName: string;
    departmentName: string | null;
}

export interface AppointmentConfirmationStateResult {
    state: AppointmentConfirmationPublicState;
    appointment: AppointmentConfirmationSummary | null;
}

export interface AppointmentConfirmationResult {
    state: 'confirmed' | 'already_confirmed';
    appointment: AppointmentConfirmationSummary;
}

function isAwaitingConfirmationStatus(status: AppointmentStatus): boolean {
    return status === 'scheduled' || status === 'rescheduled';
}

/**
 * Confirmação pública de consulta via link enviado no WhatsApp.
 * Não expõe dados sensíveis: o resumo mostra apenas primeiro nome, data/horário, profissional e departamento.
 */
export class AppointmentConfirmationService {
    constructor(
        private readonly appointmentsService: AppointmentsService,
        private readonly appointmentsRepository: IAppointmentsRepository,
        private readonly secret: string = env.JWT_SECRET,
        private readonly now: () => Date = () => new Date(),
    ) {}

    private verifyToken(token: string): { appointmentId: string; startsAtEpoch: number } {
        const payload = verifyAppointmentConfirmationToken(token, this.secret);
        if (!payload) {
            throw new AppError('Link de confirmação inválido.', 404, 'INVALID_CONFIRMATION_TOKEN');
        }
        return payload;
    }

    private findRecord(appointmentId: string): Promise<AppointmentRecord | null> {
        return this.appointmentsRepository.transaction((tx) => this.appointmentsRepository.findByIdForUpdate(appointmentId, tx));
    }

    private buildSummary(record: AppointmentRecord): AppointmentConfirmationSummary {
        const firstName = record.patientName.trim().split(/\s+/)[0] || record.patientName;
        return {
            patientFirstName: firstName,
            date: toClinicIsoDate(record.startsAt),
            startTime: toClinicTimeHHmm(record.startsAt),
            endTime: toClinicTimeHHmm(record.endsAt),
            professionalName: record.professionalName,
            departmentName: record.departmentName ?? null,
        };
    }

    private tokenMatchesAppointment(payload: { startsAtEpoch: number }, record: AppointmentRecord | null): record is AppointmentRecord {
        return Boolean(record) && Math.floor(record!.startsAt.getTime() / 1000) === payload.startsAtEpoch;
    }

    async getState(token: string): Promise<AppointmentConfirmationStateResult> {
        const payload = this.verifyToken(token);
        const record = await this.findRecord(payload.appointmentId);
        if (!this.tokenMatchesAppointment(payload, record)) {
            return { state: 'unavailable', appointment: null };
        }
        if (record.status === 'confirmed') {
            return { state: 'already_confirmed', appointment: this.buildSummary(record) };
        }
        if (isAwaitingConfirmationStatus(record.status)) {
            if (this.now().getTime() >= record.startsAt.getTime()) {
                return { state: 'expired', appointment: null };
            }
            return { state: 'pending', appointment: this.buildSummary(record) };
        }
        return { state: 'unavailable', appointment: null };
    }

    async confirm(token: string): Promise<AppointmentConfirmationResult> {
        const payload = this.verifyToken(token);
        const record = await this.findRecord(payload.appointmentId);
        if (!this.tokenMatchesAppointment(payload, record)) {
            throw new AppError('Esta consulta não está mais disponível para confirmação. Solicite um novo link à clínica.', 409, 'APPOINTMENT_NOT_CONFIRMABLE');
        }
        if (record.status === 'confirmed') {
            return { state: 'already_confirmed', appointment: this.buildSummary(record) };
        }
        if (!isAwaitingConfirmationStatus(record.status)) {
            throw new AppError('Esta consulta não está mais disponível para confirmação.', 409, 'APPOINTMENT_NOT_CONFIRMABLE');
        }
        if (this.now().getTime() >= record.startsAt.getTime()) {
            throw new AppError('O prazo para confirmar esta consulta expirou. Fale com a recepção da clínica.', 410, 'APPOINTMENT_CONFIRMATION_EXPIRED');
        }
        const confirmed = await this.appointmentsService.confirmByWhatsappLink(record.id, payload.startsAtEpoch);
        return {
            state: confirmed.alreadyConfirmed ? 'already_confirmed' : 'confirmed',
            appointment: this.buildSummary(confirmed.record),
        };
    }
}
