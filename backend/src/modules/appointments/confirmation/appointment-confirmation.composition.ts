import { appointmentsRepository } from '@/database/repositories';
import { appointmentsService } from '../appointments.composition';
import { AppointmentConfirmationPublicController } from './appointment-confirmation.public.controller';
import { AppointmentConfirmationService } from './appointment-confirmation.service';

export const appointmentConfirmationService = new AppointmentConfirmationService(appointmentsService, appointmentsRepository);
export const appointmentConfirmationPublicController = new AppointmentConfirmationPublicController(appointmentConfirmationService);
