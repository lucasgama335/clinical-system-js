import { AppError } from '@/common/exceptions/AppError';
import { formatCpf } from '@/modules/patients/budgets/patient-budgets.domain';
import type { PatientBudgetContractRow } from '@/modules/patients/budgets/patient-budgets.types';
import type { PatientClinicalEvolutionView } from '@/modules/patients/clinical-evolutions/patient-clinical-evolutions.types';
import type { PatientDocumentItem } from '@/modules/patients/documents/patient-documents.types';
import type { Patient } from '@/modules/patients/registration/patients.types';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { isMinorBirthDate } from '@/modules/whatsapp/domain/appointment-reminder';
import { getPhoneLast4, normalizeBrazilianPhone } from '@/modules/whatsapp/domain/phone';
import type { CreateSignatureSignerPersistenceInput } from './document-signatures.types';
import type { PdfSignatureLine } from './pdf/document-signature-pdf';

export interface ResolvedSigner extends CreateSignatureSignerPersistenceInput {
    normalizedPhone: string;
    pdfLine: PdfSignatureLine;
}

const ROLE_LABELS: Record<CreateSignatureSignerPersistenceInput['role'], string> = {
    patient: 'Assinatura do paciente',
    guardian: 'Assinatura do responsável legal',
    professional: 'Assinatura do profissional',
};

export function assertDocumentEligibleForSignature(document: PatientDocumentItem): void {
    if (document.type === 'prescription' && 'prescriptionKind' in document.payload && document.payload.prescriptionKind !== 'simple') {
        throw new AppError('Receituário de controle especial não está disponível para assinatura digital nesta versão.', 400, 'DOCUMENT_NOT_ELIGIBLE');
    }
}

export function resolvePatientSigner(patient: Patient, now: Date): ResolvedSigner {
    const guardianRequired = patient.isIncapable === true || isMinorBirthDate(patient.birthDate, now);
    if (guardianRequired) {
        const name = patient.legalGuardianName?.trim();
        if (!name) {
            throw new AppError('Cadastre o nome do responsável legal do paciente antes de solicitar a assinatura.', 400, 'GUARDIAN_REQUIRED');
        }
        const normalizedPhone = normalizeBrazilianPhone(patient.legalGuardianPhone);
        if (!normalizedPhone) {
            throw new AppError('O responsável legal não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
        }
        return {
            role: 'guardian',
            name,
            phone: normalizedPhone,
            phoneLast4: getPhoneLast4(normalizedPhone),
            professionalUserId: null,
            normalizedPhone,
            pdfLine: { name, detail: patient.fullName, caption: ROLE_LABELS.guardian },
        };
    }
    const normalizedPhone = normalizeBrazilianPhone(patient.phone);
    if (!normalizedPhone) {
        throw new AppError('O paciente não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
    }
    return {
        role: 'patient',
        name: patient.fullName,
        phone: normalizedPhone,
        phoneLast4: getPhoneLast4(normalizedPhone),
        professionalUserId: null,
        normalizedPhone,
        pdfLine: { name: patient.fullName, detail: null, caption: ROLE_LABELS.patient },
    };
}

export async function resolveProfessionalSigner(
    usersRepository: Pick<IUsersRepository, 'findById'>,
    userId: string | null,
    fallbackName: string,
    fallbackCouncil: string | null,
): Promise<ResolvedSigner> {
    if (!userId) {
        throw new AppError('Não foi possível identificar o profissional responsável pelo documento.', 400, 'PROFESSIONAL_NOT_FOUND');
    }
    const user = await usersRepository.findById(userId);
    if (!user) {
        throw new AppError('Profissional responsável não encontrado.', 400, 'PROFESSIONAL_NOT_FOUND');
    }
    const normalizedPhone = normalizeBrazilianPhone(user.phone);
    if (!normalizedPhone) {
        throw new AppError('O profissional responsável não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
    }
    const name = `${user.firstName} ${user.lastName}`.trim() || fallbackName;
    return {
        role: 'professional',
        name,
        phone: normalizedPhone,
        phoneLast4: getPhoneLast4(normalizedPhone),
        professionalUserId: user.id,
        normalizedPhone,
        pdfLine: { name, detail: fallbackCouncil, caption: ROLE_LABELS.professional },
    };
}

export async function resolveDocumentSigners(
    usersRepository: Pick<IUsersRepository, 'findById'>,
    document: PatientDocumentItem,
): Promise<ResolvedSigner[]> {
    assertDocumentEligibleForSignature(document);
    const professional = await resolveProfessionalSigner(
        usersRepository,
        document.professional.id,
        document.professional.name,
        document.professional.council,
    );
    return [professional];
}

export async function resolveEvolutionSigners(
    usersRepository: Pick<IUsersRepository, 'findById'>,
    patient: Patient,
    evolution: PatientClinicalEvolutionView,
    includeProfessionalSignature: boolean,
    now: Date,
): Promise<ResolvedSigner[]> {
    const signers: ResolvedSigner[] = [resolvePatientSigner(patient, now)];
    if (includeProfessionalSignature) {
        const authorId = evolution.author?.id ?? null;
        const professional = await resolveProfessionalSigner(
            usersRepository,
            authorId,
            evolution.author?.name ?? 'Profissional da equipe',
            null,
        );
        signers.push(professional);
    }
    return signers;
}

export async function resolveBudgetContractSigners(
    usersRepository: Pick<IUsersRepository, 'findById'>,
    patient: Patient,
    contract: PatientBudgetContractRow,
    responsibleProfessionalId: string | null,
    now: Date,
): Promise<ResolvedSigner[]> {
    const snapshot = contract.snapshot;
    const signers: ResolvedSigner[] = [];

    if (contract.allowPatientSignature) {
        const guardianRequired = patient.isIncapable === true || isMinorBirthDate(patient.birthDate, now);
        if (guardianRequired) {
            const guardianName = snapshot.guardian.name.trim();
            if (!guardianName) {
                throw new AppError('Informe o nome do responsável legal no contrato antes de solicitar a assinatura.', 400, 'GUARDIAN_REQUIRED');
            }
            const normalizedPhone = normalizeBrazilianPhone(snapshot.guardian.phone);
            if (!normalizedPhone) {
                throw new AppError('Informe um telefone válido com DDD para o responsável legal no contrato.', 400, 'PHONE_INVALID');
            }
            signers.push({
                role: 'guardian',
                name: guardianName,
                phone: normalizedPhone,
                phoneLast4: getPhoneLast4(normalizedPhone),
                professionalUserId: null,
                normalizedPhone,
                pdfLine: {
                    name: guardianName,
                    detail: `Responsável por ${snapshot.patient.name.trim() || patient.fullName}`,
                    caption: ROLE_LABELS.guardian,
                },
            });
        } else {
            const patientName = snapshot.patient.name.trim() || patient.fullName;
            const normalizedPhone = normalizeBrazilianPhone(snapshot.patient.phone) ?? normalizeBrazilianPhone(patient.phone);
            if (!normalizedPhone) {
                throw new AppError('Informe um telefone válido com DDD para o paciente no contrato antes de solicitar a assinatura.', 400, 'PHONE_INVALID');
            }
            signers.push({
                role: 'patient',
                name: patientName,
                phone: normalizedPhone,
                phoneLast4: getPhoneLast4(normalizedPhone),
                professionalUserId: null,
                normalizedPhone,
                pdfLine: {
                    name: patientName,
                    detail: snapshot.patient.cpf.trim() ? `CPF: ${formatCpf(snapshot.patient.cpf)}` : null,
                    caption: ROLE_LABELS.patient,
                },
            });
        }
    }

    if (contract.allowProfessionalSignature) {
        if (!responsibleProfessionalId) {
            throw new AppError('Não foi possível identificar o profissional responsável pelo orçamento.', 400, 'PROFESSIONAL_NOT_FOUND');
        }
        const user = await usersRepository.findById(responsibleProfessionalId);
        if (!user) {
            throw new AppError('Profissional responsável pelo orçamento não encontrado.', 400, 'PROFESSIONAL_NOT_FOUND');
        }
        const normalizedPhone = normalizeBrazilianPhone(user.phone);
        if (!normalizedPhone) {
            throw new AppError('O profissional responsável não possui um telefone válido com DDD cadastrado.', 400, 'PHONE_INVALID');
        }
        const name = snapshot.professional.name.trim() || `${user.firstName} ${user.lastName}`.trim();
        const detailParts = [
            snapshot.professional.councilRegistration.trim(),
            snapshot.professional.cpf.trim() ? `CPF: ${formatCpf(snapshot.professional.cpf)}` : null,
        ].filter(Boolean);
        signers.push({
            role: 'professional',
            name,
            phone: normalizedPhone,
            phoneLast4: getPhoneLast4(normalizedPhone),
            professionalUserId: user.id,
            normalizedPhone,
            pdfLine: {
                name,
                detail: detailParts.length > 0 ? detailParts.join(' • ') : null,
                caption: ROLE_LABELS.professional,
            },
        });
    }

    if (signers.length === 0) {
        throw new AppError('Habilite a assinatura digital do paciente e/ou do profissional no contrato antes de solicitar a assinatura.', 400, 'SIGNATURE_SIGNERS_REQUIRED');
    }
    return signers;
}

export function toPersistenceSigner(signer: ResolvedSigner): CreateSignatureSignerPersistenceInput {
    return {
        role: signer.role,
        name: signer.name,
        phone: signer.phone,
        phoneLast4: signer.phoneLast4,
        professionalUserId: signer.professionalUserId,
    };
}
