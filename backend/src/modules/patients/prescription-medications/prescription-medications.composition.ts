import { prescriptionMedicationsRepository } from '@/database/repositories';
import { PrescriptionMedicationsController } from './prescription-medications.controller';
import { PrescriptionMedicationsService } from './prescription-medications.service';

export const prescriptionMedicationsService = new PrescriptionMedicationsService(prescriptionMedicationsRepository);
export const prescriptionMedicationsController = new PrescriptionMedicationsController(prescriptionMedicationsService);
