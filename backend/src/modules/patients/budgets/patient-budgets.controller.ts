import { getValidatedParams } from '@/common/http/typed-request';
import { Request, Response } from 'express';
import type { CreatePatientBudgetDTO, RejectPatientBudgetDTO, SavePatientBudgetContractDTO, UpdatePatientBudgetDTO } from './patient-budgets.schemas';
import type { PatientBudgetsService } from './patient-budgets.service';

export class PatientBudgetsController {
    constructor(private readonly budgetsService: PatientBudgetsService) {}

    list = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const result = await this.budgetsService.list(id, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    show = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const result = await this.budgetsService.show(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    create = async (req: Request, res: Response): Promise<Response> => {
        const { id } = getValidatedParams<{ id: string }>(req);
        const payload = req.body as CreatePatientBudgetDTO;
        const result = await this.budgetsService.create(id, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json(result);
    };

    update = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const payload = req.body as UpdatePatientBudgetDTO;
        const result = await this.budgetsService.update(id, budgetId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    delete = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        await this.budgetsService.delete(id, budgetId, req.user.id);
        return res.status(204).send();
    };

    duplicate = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const result = await this.budgetsService.duplicate(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json(result);
    };

    approve = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const result = await this.budgetsService.approve(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    sendToDentalFollowup = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const result = await this.budgetsService.sendToDentalFollowup(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    reject = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const payload = req.body as RejectPatientBudgetDTO;
        const result = await this.budgetsService.reject(id, budgetId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    restore = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const result = await this.budgetsService.restore(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    getContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const result = await this.budgetsService.getContract(id, budgetId, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };

    saveContract = async (req: Request, res: Response): Promise<Response> => {
        const { id, budgetId } = getValidatedParams<{ id: string; budgetId: string }>(req);
        const payload = req.body as SavePatientBudgetContractDTO;
        const result = await this.budgetsService.saveContract(id, budgetId, payload, req.user.id);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json(result);
    };
}
