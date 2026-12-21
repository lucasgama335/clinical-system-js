import { auditLogsService } from '@/common/composition-root';
import {
    departmentsRepository,
    whatsappAutomationRepository,
    whatsappAutomationRulesRepository,
    whatsappCampaignsRepository,
    whatsappOutboxRepository,
    whatsappSessionsRepository,
    whatsappTemplatesRepository,
} from '@/database/repositories';
import { WhatsappAutomationRulesService } from './services/whatsapp-automation-rules.service';
import { WhatsappCampaignsService } from './services/whatsapp-campaigns.service';
import { WhatsappFilterOptionsService } from './services/whatsapp-filter-options.service';
import { WhatsappMessagesService } from './services/whatsapp-messages.service';
import { WhatsappSessionService } from './services/whatsapp-session.service';
import { WhatsappTemplatesService } from './services/whatsapp-templates.service';
import { WhatsappController } from './whatsapp.controller';

export const whatsappSessionService = new WhatsappSessionService(whatsappSessionsRepository, whatsappOutboxRepository, auditLogsService);
export const whatsappTemplatesService = new WhatsappTemplatesService(whatsappTemplatesRepository, whatsappAutomationRulesRepository, auditLogsService, whatsappSessionsRepository);
export const whatsappAutomationRulesService = new WhatsappAutomationRulesService(whatsappAutomationRulesRepository, whatsappTemplatesRepository, auditLogsService);
export const whatsappCampaignsService = new WhatsappCampaignsService(
    whatsappCampaignsRepository,
    whatsappTemplatesRepository,
    whatsappAutomationRepository,
    whatsappOutboxRepository,
    whatsappSessionsRepository,
    auditLogsService,
);
export const whatsappMessagesService = new WhatsappMessagesService(whatsappOutboxRepository, auditLogsService);
export const whatsappFilterOptionsService = new WhatsappFilterOptionsService(departmentsRepository, whatsappAutomationRepository);
export const whatsappController = new WhatsappController(
    whatsappSessionService,
    whatsappTemplatesService,
    whatsappAutomationRulesService,
    whatsappCampaignsService,
    whatsappMessagesService,
    whatsappFilterOptionsService,
);
