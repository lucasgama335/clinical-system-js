import { getValidatedQuery } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import { WhatsappAutomationRulesService } from './services/whatsapp-automation-rules.service';
import { WhatsappCampaignsService } from './services/whatsapp-campaigns.service';
import { WhatsappFilterOptionsService } from './services/whatsapp-filter-options.service';
import { WhatsappMessagesService } from './services/whatsapp-messages.service';
import { WhatsappSessionService } from './services/whatsapp-session.service';
import { WhatsappTemplatesService } from './services/whatsapp-templates.service';
import type {
    CreateWhatsappAutomationRuleDTO,
    CreateWhatsappCampaignDTO,
    UpdateWhatsappCampaignDTO,
    WhatsappCampaignEstimateDTO,
    WhatsappMessagesListQuery,
    WhatsappMetricsSummaryQuery,
    UpdateWhatsappAutomationRuleDTO,
    UpdateWhatsappSessionSettingsDTO,
    WhatsappPauseDTO,
    WhatsappTemplatePreviewBodyDTO,
    WhatsappTestMessageDTO,
} from './whatsapp.schemas';

export class WhatsappController {
    constructor(
        private readonly sessionService: WhatsappSessionService,
        private readonly templatesService?: WhatsappTemplatesService,
        private readonly automationRulesService?: WhatsappAutomationRulesService,
        private readonly campaignsService?: WhatsappCampaignsService,
        private readonly messagesService?: WhatsappMessagesService,
        private readonly filterOptionsService?: WhatsappFilterOptionsService,
    ) {}

    getSession = async (_req: Request, res: Response): Promise<Response> => {
        const session = await this.sessionService.getSessionView();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(session);
    };

    getConnectionStatus = async (_req: Request, res: Response): Promise<Response> => {
        const status = await this.sessionService.getConnectionStatus();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(status);
    };

    updateSettings = async (req: Request, res: Response): Promise<Response> => {
        const data = req.body as UpdateWhatsappSessionSettingsDTO;
        const session = await this.sessionService.updateSettings(data, req.user.id);
        return res.status(200).json(session);
    };

    connect = async (req: Request, res: Response): Promise<Response> => {
        const session = await this.sessionService.requestConnect(req.user.id);
        return res.status(200).json(session);
    };

    pause = async (req: Request, res: Response): Promise<Response> => {
        const data = req.body as WhatsappPauseDTO;
        const session = await this.sessionService.pause(req.user.id, data?.reason);
        return res.status(200).json(session);
    };

    resume = async (req: Request, res: Response): Promise<Response> => {
        const session = await this.sessionService.resume(req.user.id);
        return res.status(200).json(session);
    };

    logout = async (req: Request, res: Response): Promise<Response> => {
        const session = await this.sessionService.requestLogout(req.user.id);
        return res.status(200).json(session);
    };

    sendTestMessage = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.sessionService.sendTestMessage(req.body as WhatsappTestMessageDTO, req.user.id);
        return res.status(201).json(result);
    };

    listAutomationRules = async (_req: Request, res: Response): Promise<Response> => {
        const rules = await this.requireAutomationRulesService().list();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ rules });
    };

    createAutomationRule = async (req: Request, res: Response): Promise<Response> => {
        const rule = await this.requireAutomationRulesService().create(req.body as CreateWhatsappAutomationRuleDTO, req.user.id);
        return res.status(201).json({ rule });
    };

    updateAutomationRule = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const rule = await this.requireAutomationRulesService().update(id, req.body as UpdateWhatsappAutomationRuleDTO, req.user.id);
        return res.status(200).json({ rule });
    };

    deleteAutomationRule = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.requireAutomationRulesService().delete(id, req.user.id);
        return res.status(204).send();
    };

    estimateCampaign = async (req: Request, res: Response): Promise<Response> => {
        const result = await this.requireCampaignsService().estimate(req.body as WhatsappCampaignEstimateDTO);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    listCampaigns = async (_req: Request, res: Response): Promise<Response> => {
        const campaigns = await this.requireCampaignsService().list();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ campaigns });
    };

    getCampaign = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const campaign = await this.requireCampaignsService().getById(id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ campaign });
    };

    createCampaign = async (req: Request, res: Response): Promise<Response> => {
        const campaign = await this.requireCampaignsService().create(req.body as CreateWhatsappCampaignDTO, req.user.id);
        return res.status(201).json({ campaign });
    };

    updateCampaign = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const campaign = await this.requireCampaignsService().update(id, req.body as UpdateWhatsappCampaignDTO, req.user.id);
        return res.status(200).json({ campaign });
    };

    startCampaign = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const campaign = await this.requireCampaignsService().start(id, req.user.id);
        return res.status(200).json({ campaign });
    };

    pauseCampaign = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const campaign = await this.requireCampaignsService().pause(id, req.user.id);
        return res.status(200).json({ campaign });
    };

    cancelCampaign = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const campaign = await this.requireCampaignsService().cancel(id, req.user.id);
        return res.status(200).json({ campaign });
    };

    getFilterOptions = async (_req: Request, res: Response): Promise<Response> => {
        if (!this.filterOptionsService) {
            throw new Error('Serviço de opções de filtro do WhatsApp não configurado.');
        }
        const options = await this.filterOptionsService.list();
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(options);
    };

    listMessages = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<WhatsappMessagesListQuery>(req);
        const result = await this.requireMessagesService().list(query);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    cancelMessage = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const result = await this.requireMessagesService().cancel(id, req.user.id);
        return res.status(200).json(result);
    };

    metricsSummary = async (req: Request, res: Response): Promise<Response> => {
        const query = getValidatedQuery<WhatsappMetricsSummaryQuery>(req);
        const result = await this.requireMessagesService().metricsSummary(query);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    listTemplates = async (req: Request, res: Response): Promise<Response> => {
        const { category } = getValidatedQuery<{ category?: 'alert' | 'recommendation' | 'recall' }>(req);
        const templates = await this.requireTemplatesService().list(category);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ templates });
    };

    createTemplate = async (req: Request, res: Response): Promise<Response> => {
        const template = await this.requireTemplatesService().create(req.body, req.user.id);
        return res.status(201).json({ template });
    };

    updateTemplate = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const template = await this.requireTemplatesService().update(id, req.body, req.user.id);
        return res.status(200).json({ template });
    };

    deleteTemplate = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        await this.requireTemplatesService().delete(id, req.user.id);
        return res.status(204).send();
    };

    validateTemplate = async (req: Request, res: Response): Promise<Response> => {
        const result = this.requireTemplatesService().validate(req.body);
        return res.status(200).json(result);
    };

    previewTemplate = async (req: Request, res: Response): Promise<Response> => {
        const { id } = req.params as { id: string };
        const body = req.body as WhatsappTemplatePreviewBodyDTO;
        const preview = await this.requireTemplatesService().preview(id, body?.variables);
        return res.status(200).json(preview);
    };

    private requireTemplatesService(): WhatsappTemplatesService {
        if (!this.templatesService) {
            throw new Error('Serviço de templates do WhatsApp não configurado.');
        }
        return this.templatesService;
    }

    private requireAutomationRulesService(): WhatsappAutomationRulesService {
        if (!this.automationRulesService) {
            throw new Error('Serviço de regras de automação do WhatsApp não configurado.');
        }
        return this.automationRulesService;
    }

    private requireCampaignsService(): WhatsappCampaignsService {
        if (!this.campaignsService) {
            throw new Error('Serviço de campanhas do WhatsApp não configurado.');
        }
        return this.campaignsService;
    }

    private requireMessagesService(): WhatsappMessagesService {
        if (!this.messagesService) {
            throw new Error('Serviço de mensagens do WhatsApp não configurado.');
        }
        return this.messagesService;
    }
}
