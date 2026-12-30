import { AppError } from '@/common/exceptions/AppError';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { DocumentSignatureDeleteGuard, DocumentSignatureSummaryDTO } from '@/modules/document-signatures/document-signatures.types';
import type { IPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import type { UploadStorageRef } from '@/modules/uploads/types/uploads.types';
import type { UploadsService } from '@/modules/uploads/uploads.service';
import { collectRichTextPlainText } from './patient-budgets.domain';
import { buildBudgetContractSnapshot, mapBudgetContractView } from './patient-budgets.mapper';
import type { IPatientBudgetContractsRepository, IPatientBudgetsRepository } from './patient-budgets.repository';
import type { SavePatientBudgetContractDTO } from './patient-budgets.schemas';
import type { PatientBudgetContractRow, PatientBudgetContractView, PatientBudgetListRecord } from './patient-budgets.types';
import { buildDefaultContractSignatures, renderBudgetContractPdf } from './pdf/budget-contract-pdf';

export interface SaveBudgetContractParams {
    budgetsRepository: IPatientBudgetsRepository;
    contractsRepository: IPatientBudgetContractsRepository;
    uploadsService?: Pick<UploadsService, 'storeGeneratedFile' | 'releaseUpload' | 'deleteObjectAfterCommit'>;
    signatureDeleteGuard?: DocumentSignatureDeleteGuard;
    auditLogger: IAuditLogger;
    timelineRecorder: IPatientTimelineRecorder;
    getSignatureSummary: (patientId: string, contractId: string) => Promise<DocumentSignatureSummaryDTO | null>;
    now: Date;
    patientId: string;
    budgetId: string;
    record: PatientBudgetListRecord;
    dto: SavePatientBudgetContractDTO;
    actorId: string;
}

export async function saveBudgetContractHelper(params: SaveBudgetContractParams): Promise<{ contract: PatientBudgetContractView }> {
    const {
        budgetsRepository,
        contractsRepository,
        uploadsService,
        signatureDeleteGuard,
        auditLogger,
        timelineRecorder,
        getSignatureSummary,
        now,
        patientId,
        budgetId,
        record,
        dto,
        actorId,
    } = params;

    if (record.budget.status !== 'approved') {
        throw new AppError('O contrato só pode ser gerado para orçamentos aprovados.', 409, 'BUDGET_NOT_APPROVED');
    }
    if (!uploadsService) {
        throw new AppError('Serviço de uploads não configurado para gerar o PDF do contrato.', 500, 'UPLOAD_SERVICE_UNAVAILABLE');
    }
    const existing = await contractsRepository.findByBudgetId(patientId, budgetId);
    if (existing) {
        if (dto.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
            throw new AppError('Este contrato foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'BUDGET_CONTRACT_CONFLICT');
        }
        await signatureDeleteGuard?.assertCanUpdateTarget?.(patientId, 'budget_contract', existing.id);
    }
    const plainText = collectRichTextPlainText(dto.content);
    if (!plainText) {
        throw new AppError('Informe o conteúdo do contrato antes de gerar o PDF.', 400);
    }
    const snapshot = buildBudgetContractSnapshot(dto.snapshot, record.budget, record.items, now);
    const fileName = `contrato-orcamento-${record.budget.number}.pdf`;
    const pdfBuffer = await renderBudgetContractPdf({
        title: dto.title,
        content: dto.content,
        snapshot,
        signatures: buildDefaultContractSignatures(snapshot, dto.allowPatientSignature, dto.allowProfessionalSignature),
    });
    const newUpload = await uploadsService.storeGeneratedFile({
        purpose: 'budget_contract_file',
        patientId,
        actorId,
        originalFilename: fileName,
        mimeType: 'application/pdf',
        buffer: pdfBuffer,
    });
    let oldReleased: UploadStorageRef | null = null;
    let replacedExisting = Boolean(existing);
    let hadOldUpload = false;
    let contractRow: PatientBudgetContractRow;
    try {
        contractRow = await budgetsRepository.transaction(async (tx) => {
            const lockedBudget = await budgetsRepository.findRowByIdForUpdate(budgetId, tx);
            if (!lockedBudget || lockedBudget.patientId !== patientId) {
                throw new AppError('Orçamento não encontrado.', 404);
            }
            if (lockedBudget.status !== 'approved') {
                throw new AppError('O contrato só pode ser gerado para orçamentos aprovados.', 409, 'BUDGET_NOT_APPROVED');
            }
            const lockedContract = await contractsRepository.findByBudgetId(patientId, budgetId, tx);
            replacedExisting = Boolean(lockedContract);
            if (lockedContract) {
                if (dto.expectedUpdatedAt && lockedContract.updatedAt.getTime() !== new Date(dto.expectedUpdatedAt).getTime()) {
                    throw new AppError('Este contrato foi alterado por outro usuário. Recarregue antes de salvar.', 409, 'BUDGET_CONTRACT_CONFLICT');
                }
                await signatureDeleteGuard?.assertCanUpdateTarget?.(patientId, 'budget_contract', lockedContract.id, tx);
            }
            const liveOldUploadId = lockedContract?.pdfUploadId ?? null;
            hadOldUpload = Boolean(liveOldUploadId);
            const saved = await contractsRepository.upsert(
                {
                    budgetId,
                    patientId,
                    title: dto.title,
                    content: dto.content,
                    snapshot,
                    allowPatientSignature: dto.allowPatientSignature,
                    allowProfessionalSignature: dto.allowProfessionalSignature,
                    pdfUploadId: newUpload.id,
                    generatedById: actorId,
                },
                tx,
            );
            if (liveOldUploadId && liveOldUploadId !== newUpload.id) {
                oldReleased = await uploadsService.releaseUpload(
                    {
                        uploadId: liveOldUploadId,
                        expectedOwnerEntityType: 'patient',
                        expectedOwnerEntityId: patientId,
                    },
                    tx,
                );
            }
            await auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PATIENT_BUDGET_CONTRACT_SAVED,
                    entityType: 'patient_budget_contract',
                    entityId: saved.id,
                    subjectId: patientId,
                    metadata: {
                        budgetId,
                        replaced: replacedExisting,
                        allowPatientSignature: dto.allowPatientSignature,
                        allowProfessionalSignature: dto.allowProfessionalSignature,
                    },
                },
                tx,
            );
            await timelineRecorder.record(
                {
                    patientId,
                    actorId,
                    category: 'document',
                    visibility: 'clinical',
                    action: PATIENT_TIMELINE_ACTIONS.PATIENT_BUDGET_CONTRACT_SAVED,
                    title: replacedExisting ? 'Contrato atualizado' : 'Contrato gerado',
                    summary: `${saved.title} — orçamento #${record.budget.number}${hadOldUpload ? ' (PDF regenerado)' : ''}.`,
                    entityType: 'patient_budget_contract',
                    entityId: saved.id,
                    metadata: { budgetId, generatedAt: saved.generatedAt.toISOString() },
                    occurredAt: now,
                },
                tx,
            );
            return saved;
        });
    } catch (error) {
        const released = await uploadsService.releaseUpload({
            uploadId: newUpload.id,
            expectedOwnerEntityType: 'patient',
            expectedOwnerEntityId: patientId,
        });
        if (released) {
            await uploadsService.deleteObjectAfterCommit(released);
        }
        throw error;
    }
    if (oldReleased) {
        await uploadsService.deleteObjectAfterCommit(oldReleased);
    }
    const signature = await getSignatureSummary(patientId, contractRow.id);
    return { contract: mapBudgetContractView(contractRow, signature) };
}
