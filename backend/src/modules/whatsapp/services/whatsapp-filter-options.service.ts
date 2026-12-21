import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import type { IWhatsappAutomationRepository } from '../repositories/whatsapp-automation.repository';

export interface WhatsappFilterOptions {
    departments: Array<{ id: string; name: string }>;
    professionals: Array<{ id: string; name: string }>;
}

/**
 * Opções para os filtros de departamento/profissional das telas de regras e campanhas.
 * Evita exigir permissões de Departamentos ou Agenda apenas para popular seletores do WhatsApp.
 */
export class WhatsappFilterOptionsService {
    constructor(
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'listSummary'>,
        private readonly automationRepository: Pick<IWhatsappAutomationRepository, 'listActiveProfessionals'>,
    ) {}

    async list(): Promise<WhatsappFilterOptions> {
        const [departments, professionals] = await Promise.all([this.departmentsRepository.listSummary(500), this.automationRepository.listActiveProfessionals()]);
        return { departments, professionals };
    }
}
