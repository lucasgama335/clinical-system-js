import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { isValidDocumentForPersonType, normalizeDocument } from '@/common/utils/document';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IFinancialPartnersRepository } from './financial-partners.repository';
import type { CreatePartnerInput, FinancialPartner, FinancialPersonType, PartnerOptionsFilters, PartnersListFilters, UpdatePartnerInput } from './expenses.types';

export class FinancialPartnersService {
    constructor(
        private readonly partnersRepository: IFinancialPartnersRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    private assertValidDocument(document: string | null, personType: FinancialPersonType): void {
        if (!document) return;
        if (!isValidDocumentForPersonType(document, personType)) {
            throw new AppError(personType === 'individual' ? 'Informe um CPF válido.' : 'Informe um CNPJ válido.', 400);
        }
    }

    async list(page: number, limit: number, filters?: PartnersListFilters) {
        const { partners, total } = await this.partnersRepository.findMany(page, limit, filters);
        return {
            partners,
            meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
        };
    }

    async show(id: string): Promise<FinancialPartner> {
        const partner = await this.partnersRepository.findById(id);
        if (!partner) {
            throw new AppError('Parceiro financeiro não encontrado em nossa base de dados.', 404);
        }
        return partner;
    }

    async options(filters?: PartnerOptionsFilters) {
        return this.partnersRepository.listOptions(filters);
    }

    async create(data: CreatePartnerInput, actorId: string): Promise<FinancialPartner> {
        assertActorId(actorId);

        const name = data.name.trim();
        if (name.length < 2) {
            throw new AppError('O nome deve ter no mínimo 2 caracteres.', 400);
        }
        const personType = data.personType ?? 'company';
        const document = normalizeDocument(data.document);
        this.assertValidDocument(document, personType);

        if (document) {
            const existing = await this.partnersRepository.findByDocument(document);
            if (existing) {
                throw new AppError('Já existe um parceiro cadastrado com este documento.', 409);
            }
        }

        return this.partnersRepository.transaction(async (tx) => {
            const created = await this.partnersRepository.create(
                {
                    ...data,
                    name,
                    personType,
                    kind: data.kind ?? 'supplier',
                    document,
                    email: data.email?.trim().toLowerCase() || null,
                    phone: data.phone?.trim() || null,
                    notes: data.notes?.trim() || null,
                    isActive: data.isActive ?? true,
                    createdById: actorId,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_PARTNER_CREATED,
                    entityType: 'financial_partner',
                    entityId: created.id,
                    metadata: {
                        kind: created.kind,
                        personType: created.personType,
                        hasDocument: Boolean(created.document),
                        isActive: created.isActive,
                    },
                },
                tx,
            );

            return created;
        });
    }

    async update(id: string, data: UpdatePartnerInput, actorId: string): Promise<FinancialPartner> {
        assertActorId(actorId);

        const existing = await this.partnersRepository.findById(id);
        if (!existing) {
            throw new AppError('Parceiro financeiro não encontrado em nossa base de dados.', 404);
        }

        const nextName = data.name !== undefined ? data.name.trim() : existing.name;
        if (nextName.length < 2) {
            throw new AppError('O nome deve ter no mínimo 2 caracteres.', 400);
        }
        const nextPersonType = data.personType ?? existing.personType;
        const nextDocument = data.document !== undefined ? normalizeDocument(data.document) : existing.document;
        this.assertValidDocument(nextDocument, nextPersonType);

        if (nextDocument && nextDocument !== existing.document) {
            const duplicate = await this.partnersRepository.findByDocument(nextDocument, id);
            if (duplicate) {
                throw new AppError('Já existe um parceiro cadastrado com este documento.', 409);
            }
        }

        const payload: UpdatePartnerInput = {
            ...(data.kind !== undefined ? { kind: data.kind } : {}),
            ...(data.personType !== undefined ? { personType: data.personType } : {}),
            ...(data.name !== undefined ? { name: nextName } : {}),
            ...(data.document !== undefined ? { document: nextDocument } : {}),
            ...(data.email !== undefined ? { email: data.email?.trim().toLowerCase() || null } : {}),
            ...(data.phone !== undefined ? { phone: data.phone?.trim() || null } : {}),
            ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        };

        const changedFields = Object.keys(payload);
        if (changedFields.length === 0) {
            return existing;
        }

        return this.partnersRepository.transaction(async (tx) => {
            const updated = await this.partnersRepository.update(id, { ...payload, updatedById: actorId }, tx);
            if (!updated) {
                throw new AppError('Parceiro financeiro não encontrado em nossa base de dados.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_PARTNER_UPDATED,
                    entityType: 'financial_partner',
                    entityId: id,
                    metadata: { changedFields },
                },
                tx,
            );

            return updated;
        });
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);

        const existing = await this.partnersRepository.findById(id);
        if (!existing) {
            throw new AppError('Parceiro financeiro não encontrado em nossa base de dados.', 404);
        }

        if (await this.partnersRepository.isReferenced(id)) {
            throw new AppError('Este parceiro está vinculado a despesas ou despesas recorrentes. Inative-o em vez de excluí-lo.', 409);
        }

        await this.partnersRepository.transaction(async (tx) => {
            await this.partnersRepository.delete(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_PARTNER_DELETED,
                    entityType: 'financial_partner',
                    entityId: id,
                    metadata: { kind: existing.kind },
                },
                tx,
            );
        });
    }
}
