import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { formatCentsToBRL } from '@/features/financial/utils/money';
import {
    fetchBudgetContractTemplate,
    useBudgetContractTemplates,
} from '@/features/patients/api/budgetContractTemplatesApi';
import {
    useDocumentSignature,
    type DocumentSignatureTarget,
} from '@/features/patients/api/documentSignaturesApi';
import { useSavePatientBudgetContract } from '@/features/patients/api/budgetsApi';
import { PERMISSIONS } from '@/shared/constants/permissions';
import type {
    ApiBudgetContract,
    ApiPatientBudgetDetail,
    BudgetContractEditableSnapshot,
    BudgetRichTextDocument,
} from '@/features/patients/types/budgets';
import type { ApiPatient } from '@/features/patients/types/patient';
import {
    buildEditableContractSnapshot,
    DEFAULT_CONTRACT_CONTENT,
    DEFAULT_CONTRACT_TITLE,
    extractUsedContractVariables,
    formatBudgetDate,
    formatBudgetRegions,
    isGuardianRequiredForPatient,
    validateContractForSave,
} from '@/features/patients/utils/budgets';
import { calculateAge } from '@/features/patients/utils/clinical';
import { isSignatureActive } from '@/features/patients/utils/documentSignatures';
import { DocumentSignatureModal } from '@/features/patients/components/signatures/DocumentSignatureModal';
import { fetchUploadBlob } from '@/features/uploads/api/uploadsApi';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { openSafeBlobInNewTab, triggerSafeBlobDownload } from '@/shared/utils/openSafeBlob';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { formatCpfMask, formatPhoneMask } from '@/shared/utils/masks';
import {
    AlertTriangle,
    Download,
    ExternalLink,
    FileSignature,
    FileText,
    RefreshCw,
    Save,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContractRichTextEditor } from './ContractRichTextEditor';
import { ContractTemplateFormModal } from './ContractTemplateFormModal';
import { ContractTemplatesManagerModal } from './ContractTemplatesManagerModal';

interface BudgetContractModalProps {
    open: boolean;
    onClose: () => void;
    patient: ApiPatient;
    budget: ApiPatientBudgetDetail;
    canManage: boolean;
    onSaved?: (contract: ApiBudgetContract) => void;
}

function ContractFieldLabel({ children }: { children: React.ReactNode }) {
    return (
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {children}
        </span>
    );
}

function ContractSnapshotSection({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-800 dark:text-brand-300">
                {title}
            </h3>
            {children}
        </section>
    );
}

interface ContractDraftBaseline {
    title: string;
    content: BudgetRichTextDocument;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
}

function BudgetContractModalContent({
    open,
    onClose,
    patient,
    budget,
    canManage,
    onSaved,
}: BudgetContractModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const { data: currentUser } = useCurrentUser();
    const saveMutation = useSavePatientBudgetContract(patient.id, budget.id);
    const guardianRequired = isGuardianRequiredForPatient(patient);
    const canShowTemplates =
        can(PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_SHOW) ||
        can(PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE);
    const canManageTemplates = can(PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE);
    const canUseTemplates = canShowTemplates || canManageTemplates;

    const [baseline, setBaseline] = useState<ContractDraftBaseline>(() => ({
        title: budget.contract?.title ?? DEFAULT_CONTRACT_TITLE,
        content: budget.contract?.content ?? DEFAULT_CONTRACT_CONTENT,
        allowPatientSignature: budget.contract?.allowPatientSignature ?? false,
        allowProfessionalSignature: budget.contract?.allowProfessionalSignature ?? false,
    }));
    const [title, setTitle] = useState(baseline.title);
    const [content, setContent] = useState<BudgetRichTextDocument>(baseline.content);
    const [snapshot, setSnapshot] = useState<BudgetContractEditableSnapshot>(() =>
        buildEditableContractSnapshot({
            contract: budget.contract,
            patient,
            budget,
            currentUser,
            responsibleProfessionalName: budget.responsibleProfessional.name,
        }),
    );
    const [allowPatientSignature, setAllowPatientSignature] = useState(
        baseline.allowPatientSignature,
    );
    const [allowProfessionalSignature, setAllowProfessionalSignature] = useState(
        baseline.allowProfessionalSignature,
    );
    const [savedContract, setSavedContract] = useState<ApiBudgetContract | null>(
        budget.contract ?? null,
    );
    const [confirmIssuesOpen, setConfirmIssuesOpen] = useState(false);
    const [signatureModalOpen, setSignatureModalOpen] = useState(false);
    const [pdfAction, setPdfAction] = useState<'view' | 'download' | null>(null);
    const [selectedTemplateId, setSelectedTemplateId] = useState(
        budget.contract ? '' : '__system__',
    );
    const [applyingTemplate, setApplyingTemplate] = useState(false);
    const [pendingTemplateSelection, setPendingTemplateSelection] = useState<string | null>(null);
    const [saveAsTemplateOpen, setSaveAsTemplateOpen] = useState(false);
    const [managerOpen, setManagerOpen] = useState(false);
    const draftTouchedRef = useRef(false);
    const autoAppliedDefaultRef = useRef(false);

    const templatesQuery = useBudgetContractTemplates(
        { page: 1, limit: 100 },
        open && canUseTemplates,
    );
    const templates = useMemo(
        () => templatesQuery.data?.templates ?? [],
        [templatesQuery.data],
    );
    const defaultTemplate = templates.find((template) => template.isDefault) ?? null;
    const selectedTemplateValue =
        selectedTemplateId === '__system__' ||
        selectedTemplateId === '' ||
        templatesQuery.isLoading ||
        templates.some((template) => template.id === selectedTemplateId)
            ? selectedTemplateId
            : budget.contract
              ? ''
              : '__system__';

    const hasUnsavedDraft =
        title.trim() !== baseline.title.trim() ||
        JSON.stringify(content) !== JSON.stringify(baseline.content) ||
        allowPatientSignature !== baseline.allowPatientSignature ||
        allowProfessionalSignature !== baseline.allowProfessionalSignature;

    const applyDraft = useCallback((draft: ContractDraftBaseline) => {
        setTitle(draft.title);
        setContent(draft.content);
        setAllowPatientSignature(draft.allowPatientSignature);
        setAllowProfessionalSignature(draft.allowProfessionalSignature);
        setBaseline(draft);
        draftTouchedRef.current = false;
    }, []);

    useEffect(() => {
        if (budget.contract || autoAppliedDefaultRef.current || !canUseTemplates) return;
        if (templatesQuery.isLoading) return;
        autoAppliedDefaultRef.current = true;
        if (templatesQuery.isError || !defaultTemplate || draftTouchedRef.current) return;
        let cancelled = false;
        void fetchBudgetContractTemplate(defaultTemplate.id)
            .then((template) => {
                if (cancelled || draftTouchedRef.current) return;
                applyDraft({
                    title: template.title,
                    content: template.content,
                    allowPatientSignature: template.allowPatientSignature,
                    allowProfessionalSignature: template.allowProfessionalSignature,
                });
                setSelectedTemplateId(template.id);
            })
            .catch(() => {
                // Falha ao carregar o modelo padrão não impede usar o contrato padrão do sistema.
            });
        return () => {
            cancelled = true;
        };
    }, [
        applyDraft,
        budget.contract,
        canUseTemplates,
        defaultTemplate,
        templatesQuery.isError,
        templatesQuery.isLoading,
    ]);

    const applyTemplateValue = async (value: string) => {
        if (value === '__system__') {
            applyDraft({
                title: DEFAULT_CONTRACT_TITLE,
                content: DEFAULT_CONTRACT_CONTENT,
                allowPatientSignature: false,
                allowProfessionalSignature: false,
            });
            setSelectedTemplateId('__system__');
            return;
        }
        setApplyingTemplate(true);
        try {
            const template = await fetchBudgetContractTemplate(value);
            applyDraft({
                title: template.title,
                content: template.content,
                allowPatientSignature: template.allowPatientSignature,
                allowProfessionalSignature: template.allowProfessionalSignature,
            });
            setSelectedTemplateId(template.id);
            addToast({
                variant: 'info',
                title: 'Modelo aplicado',
                description: `O modelo "${template.name}" foi carregado no contrato.`,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível aplicar o modelo',
                description: getApiErrorMessage(error),
            });
        } finally {
            setApplyingTemplate(false);
        }
    };

    const handleTemplateSelection = (value: string) => {
        if (!value || value === selectedTemplateValue || applyingTemplate) return;
        if (hasUnsavedDraft) {
            setPendingTemplateSelection(value);
            return;
        }
        void applyTemplateValue(value);
    };

    const signatureTarget: DocumentSignatureTarget | null = savedContract
        ? { patientId: patient.id, kind: 'budget_contract', targetId: budget.id }
        : null;
    const signatureQuery = useDocumentSignature(signatureTarget, open && Boolean(savedContract));
    const signature = signatureQuery.data ?? savedContract?.signature ?? null;
    const contractLocked = Boolean(
        signature && (isSignatureActive(signature.status) || signature.status === 'signed'),
    );

    const updateSnapshot = <T extends keyof BudgetContractEditableSnapshot>(
        section: T,
        patch: Partial<BudgetContractEditableSnapshot[T]>,
    ) => {
        setSnapshot((current) => ({
            ...current,
            [section]: { ...current[section], ...patch },
        }));
    };

    const validation = useMemo(
        () => validateContractForSave({ content, snapshot, guardianRequired }),
        [content, snapshot, guardianRequired],
    );
    const usedVariables = useMemo(() => extractUsedContractVariables(content), [content]);
    const pendingCount = validation.missingFields.length + validation.missingVariables.length;

    const snapshotAge = useMemo(() => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.patient.birthDate)) return null;
        return calculateAge(snapshot.patient.birthDate);
    }, [snapshot.patient.birthDate]);

    const executeSave = async () => {
        const plainText = content.content.length > 0;
        if (title.trim().length < 2) {
            addToast({
                variant: 'error',
                title: 'Título obrigatório',
                description: 'Informe um título para o contrato.',
            });
            return;
        }
        if (!plainText) {
            addToast({
                variant: 'error',
                title: 'Conteúdo obrigatório',
                description: 'Informe o conteúdo do contrato antes de gerar o PDF.',
            });
            return;
        }
        try {
            const contract = await saveMutation.mutateAsync({
                title: title.trim(),
                content,
                allowPatientSignature,
                allowProfessionalSignature,
                snapshot,
                ...(savedContract ? { expectedUpdatedAt: savedContract.updatedAt } : {}),
            });
            setSavedContract(contract);
            applyDraft({
                title: contract.title,
                content: contract.content,
                allowPatientSignature: contract.allowPatientSignature,
                allowProfessionalSignature: contract.allowProfessionalSignature,
            });
            addToast({
                variant: 'success',
                title: savedContract ? 'Contrato atualizado' : 'Contrato gerado',
                description: 'O PDF do contrato foi gerado com sucesso.',
            });
            onSaved?.(contract);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível gerar o contrato',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleSaveClick = () => {
        if (!canManage || contractLocked) return;
        if (pendingCount > 0) {
            setConfirmIssuesOpen(true);
            return;
        }
        void executeSave();
    };

    const handleOpenPdf = async (mode: 'view' | 'download') => {
        if (!savedContract?.pdfUrl || pdfAction) return;
        const url = savedContract.pdfUrl;
        setPdfAction(mode);
        let previewWindow: Window | null = null;
        if (mode === 'view') {
            previewWindow = window.open('', '_blank');
            if (previewWindow) previewWindow.opener = null;
        }
        try {
            const blob = await fetchUploadBlob(url);
            const filename = `contrato-orcamento-${budget.number}.pdf`;
            if (mode === 'view') {
                openSafeBlobInNewTab(blob, filename, previewWindow);
            } else {
                previewWindow?.close();
                triggerSafeBlobDownload(blob, filename);
            }
        } catch (error) {
            previewWindow?.close();
            addToast({
                variant: 'error',
                title: 'Não foi possível abrir o PDF',
                description: getApiErrorMessage(error, 'Não foi possível carregar o arquivo do contrato.'),
            });
        } finally {
            setPdfAction(null);
        }
    };

    const signatureManageable = Boolean(savedContract) && (allowPatientSignature || allowProfessionalSignature || Boolean(signature));
    const signatureIsBlockingEdit = contractLocked;

    return (
        <div className="flex flex-col gap-4 lg:flex-1 lg:min-h-0">
            <div className="grid grid-cols-1 gap-4 lg:flex-1 lg:min-h-0 lg:grid-cols-[360px_minmax(0,1fr)]">
                <aside className="space-y-3 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                    <ContractSnapshotSection title="Paciente">
                        <Input
                            label="Nome do paciente"
                            requiredMark
                            disabled={contractLocked || !canManage}
                            value={snapshot.patient.name}
                            onChange={(event) => updateSnapshot('patient', { name: event.target.value })}
                        />
                        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                            <Input
                                label="CPF"
                                requiredMark
                                inputMode="numeric"
                                maxLength={14}
                                disabled={contractLocked || !canManage}
                                value={formatCpfMask(snapshot.patient.cpf)}
                                onChange={(event) =>
                                    updateSnapshot('patient', { cpf: formatCpfMask(event.target.value) })
                                }
                            />
                            <Input
                                label="RG"
                                requiredMark
                                disabled={contractLocked || !canManage}
                                maxLength={30}
                                value={snapshot.patient.rg}
                                onChange={(event) => updateSnapshot('patient', { rg: event.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                            <Input
                                label="Data de nascimento"
                                type="date"
                                requiredMark
                                disabled={contractLocked || !canManage}
                                value={snapshot.patient.birthDate}
                                onChange={(event) =>
                                    updateSnapshot('patient', { birthDate: event.target.value })
                                }
                            />
                            <Input
                                label="Idade"
                                readOnly
                                tabIndex={-1}
                                aria-label="Idade"
                                className="cursor-default bg-slate-50 text-slate-700 dark:bg-slate-950/50 dark:text-slate-300"
                                value={
                                    snapshotAge !== null
                                        ? `${snapshotAge} ${snapshotAge === 1 ? 'ano' : 'anos'}`
                                        : 'Calculada automaticamente'
                                }
                            />
                        </div>
                        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                            <Input
                                label="E-mail"
                                type="email"
                                disabled={contractLocked || !canManage}
                                value={snapshot.patient.email}
                                onChange={(event) => updateSnapshot('patient', { email: event.target.value })}
                            />
                            <Input
                                label="Telefone"
                                type="tel"
                                inputMode="tel"
                                maxLength={15}
                                disabled={contractLocked || !canManage}
                                value={formatPhoneMask(snapshot.patient.phone)}
                                onChange={(event) =>
                                    updateSnapshot('patient', { phone: formatPhoneMask(event.target.value) })
                                }
                            />
                        </div>
                        <Textarea
                            label="Endereço"
                            requiredMark
                            rows={2}
                            disabled={contractLocked || !canManage}
                            value={snapshot.patient.address}
                            onChange={(event) => updateSnapshot('patient', { address: event.target.value })}
                        />
                    </ContractSnapshotSection>

                    <ContractSnapshotSection title="Responsável legal (quando houver)">
                        <Input
                            label="Nome do responsável"
                            requiredMark={guardianRequired}
                            disabled={contractLocked || !canManage}
                            value={snapshot.guardian.name}
                            onChange={(event) => updateSnapshot('guardian', { name: event.target.value })}
                        />
                        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                            <Input
                                label="CPF do responsável"
                                requiredMark={guardianRequired}
                                inputMode="numeric"
                                maxLength={14}
                                disabled={contractLocked || !canManage}
                                value={formatCpfMask(snapshot.guardian.cpf)}
                                onChange={(event) =>
                                    updateSnapshot('guardian', { cpf: formatCpfMask(event.target.value) })
                                }
                            />
                            <Input
                                label="Telefone do responsável"
                                requiredMark={guardianRequired}
                                type="tel"
                                inputMode="tel"
                                maxLength={15}
                                disabled={contractLocked || !canManage}
                                value={formatPhoneMask(snapshot.guardian.phone)}
                                onChange={(event) =>
                                    updateSnapshot('guardian', { phone: formatPhoneMask(event.target.value) })
                                }
                            />
                        </div>
                    </ContractSnapshotSection>

                    <ContractSnapshotSection title="Profissional responsável">
                        <Input
                            label="Nome do profissional"
                            requiredMark
                            disabled={contractLocked || !canManage}
                            value={snapshot.professional.name}
                            onChange={(event) =>
                                updateSnapshot('professional', { name: event.target.value })
                            }
                        />
                        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                            <Input
                                label="CPF do profissional"
                                requiredMark
                                inputMode="numeric"
                                maxLength={14}
                                disabled={contractLocked || !canManage}
                                value={formatCpfMask(snapshot.professional.cpf)}
                                onChange={(event) =>
                                    updateSnapshot('professional', {
                                        cpf: formatCpfMask(event.target.value),
                                    })
                                }
                            />
                            <Input
                                label="Registro do conselho"
                                requiredMark
                                placeholder="Ex.: CRO-SP 12345"
                                disabled={contractLocked || !canManage}
                                value={snapshot.professional.councilRegistration}
                                onChange={(event) =>
                                    updateSnapshot('professional', {
                                        councilRegistration: event.target.value,
                                    })
                                }
                            />
                        </div>
                    </ContractSnapshotSection>

                    <ContractSnapshotSection title="Clínica">
                        <Input
                            label="Nome da clínica"
                            requiredMark
                            disabled={contractLocked || !canManage}
                            value={snapshot.clinic.name}
                            onChange={(event) => updateSnapshot('clinic', { name: event.target.value })}
                        />
                        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                            <Input
                                label="CNPJ"
                                requiredMark
                                disabled={contractLocked || !canManage}
                                value={snapshot.clinic.cnpj}
                                onChange={(event) => updateSnapshot('clinic', { cnpj: event.target.value })}
                            />
                            <Input
                                label="Telefone"
                                requiredMark
                                type="tel"
                                inputMode="tel"
                                maxLength={15}
                                disabled={contractLocked || !canManage}
                                value={formatPhoneMask(snapshot.clinic.phone)}
                                onChange={(event) =>
                                    updateSnapshot('clinic', { phone: formatPhoneMask(event.target.value) })
                                }
                            />
                        </div>
                        <Textarea
                            label="Endereço da clínica"
                            requiredMark
                            rows={2}
                            disabled={contractLocked || !canManage}
                            value={snapshot.clinic.address}
                            onChange={(event) => updateSnapshot('clinic', { address: event.target.value })}
                        />
                    </ContractSnapshotSection>

                    <ContractSnapshotSection title="Orçamento vinculado">
                        <dl className="space-y-1.5 text-xs">
                            <div className="flex justify-between gap-3">
                                <dt className="text-slate-500 dark:text-slate-400">Nome / número</dt>
                                <dd className="text-right font-medium text-slate-800 dark:text-slate-200">
                                    #{budget.number} — {budget.description}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-3">
                                <dt className="text-slate-500 dark:text-slate-400">Data</dt>
                                <dd className="font-medium text-slate-800 dark:text-slate-200">
                                    {formatBudgetDate(budget.issueDate)}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-3">
                                <dt className="text-slate-500 dark:text-slate-400">Subtotal</dt>
                                <dd className="font-mono font-medium text-slate-800 dark:text-slate-200">
                                    {formatCentsToBRL(budget.subtotalCents)}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-3">
                                <dt className="text-slate-500 dark:text-slate-400">Desconto</dt>
                                <dd className="font-mono font-medium text-slate-800 dark:text-slate-200">
                                    -{formatCentsToBRL(budget.discountCents)}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5 dark:border-slate-800">
                                <dt className="font-semibold text-slate-800 dark:text-slate-200">Valor total</dt>
                                <dd className="font-mono font-bold text-brand-800 dark:text-brand-300">
                                    {formatCentsToBRL(budget.totalCents)}
                                </dd>
                            </div>
                        </dl>
                        <div className="space-y-1.5 border-t border-slate-200 pt-2 dark:border-slate-800">
                            <ContractFieldLabel>Tratamentos</ContractFieldLabel>
                            <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                                {budget.items.map((item) => (
                                    <li key={item.id} className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-950/50">
                                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                                            {item.serviceName}
                                        </div>
                                        <div>
                                            {item.professionalName} • {formatCentsToBRL(item.totalPriceCents)}
                                        </div>
                                        {item.serviceType === 'odontologia' && item.regions.length > 0 && (
                                            <div>Regiões: {formatBudgetRegions(item.regions)}</div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            <span>Data de geração</span>
                            <span>
                                {savedContract
                                    ? formatDateTime(savedContract.generatedAt, { withSeconds: false })
                                    : 'Gerada ao salvar o contrato'}
                            </span>
                        </div>
                    </ContractSnapshotSection>

                    <ContractSnapshotSection title="Assinatura digital">
                        <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                        Permitir assinatura digital do paciente
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Envia o contrato para o paciente (ou responsável legal) assinar.
                                    </p>
                                </div>
                                <Switch
                                    checked={allowPatientSignature}
                                    disabled={contractLocked || !canManage}
                                    onChange={(next) => {
                                        draftTouchedRef.current = true;
                                        setAllowPatientSignature(next);
                                    }}
                                    ariaLabel="Permitir assinatura digital do paciente"
                                />
                            </div>
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                        Permitir assinatura digital do profissional
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Envia o contrato para o profissional responsável assinar.
                                    </p>
                                </div>
                                <Switch
                                    checked={allowProfessionalSignature}
                                    disabled={contractLocked || !canManage}
                                    onChange={(next) => {
                                        draftTouchedRef.current = true;
                                        setAllowProfessionalSignature(next);
                                    }}
                                    ariaLabel="Permitir assinatura digital do profissional"
                                />
                            </div>
                        </div>
                    </ContractSnapshotSection>
                </aside>

                <main className="min-w-0 space-y-3 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                    {canUseTemplates && (
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
                            <label
                                htmlFor="budget-contract-template-select"
                                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                            >
                                Modelo de contrato
                            </label>
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                                <div className="min-w-0 flex-1">
                                    <select
                                        id="budget-contract-template-select"
                                        value={selectedTemplateValue}
                                        disabled={
                                            contractLocked ||
                                            !canManage ||
                                            applyingTemplate ||
                                            templatesQuery.isLoading
                                        }
                                        onChange={(event) =>
                                            handleTemplateSelection(event.target.value)
                                        }
                                        className="block w-full min-h-11 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                    >
                                        {budget.contract && selectedTemplateId === '' && (
                                            <option value="">Contrato atual / personalizado</option>
                                        )}
                                        <option value="__system__">
                                            Contrato padrão do sistema
                                        </option>
                                        {templates.map((template) => (
                                            <option key={template.id} value={template.id}>
                                                {template.name}
                                                {template.isDefault ? ' (padrão)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                {canManageTemplates && (
                                    <div className="flex flex-wrap gap-2 sm:shrink-0">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            className="min-h-11 rounded-xl"
                                            disabled={
                                                contractLocked ||
                                                !canManage ||
                                                applyingTemplate
                                            }
                                            leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                                            onClick={() => setSaveAsTemplateOpen(true)}
                                        >
                                            Salvar como modelo
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            className="min-h-11 rounded-xl"
                                            leftIcon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
                                            onClick={() => setManagerOpen(true)}
                                        >
                                            Gerenciar modelos
                                        </Button>
                                    </div>
                                )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {templatesQuery.isError
                                    ? 'Não foi possível carregar os modelos de contrato.'
                                    : templatesQuery.isLoading
                                      ? 'Carregando modelos de contrato...'
                                      : 'Aplicar um modelo substitui o título, o texto e as preferências de assinatura do rascunho atual.'}
                            </p>
                        </div>
                    )}

                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                        <Input
                            label="Título do contrato"
                            requiredMark
                            disabled={contractLocked || !canManage}
                            maxLength={200}
                            value={title}
                            onChange={(event) => {
                                draftTouchedRef.current = true;
                                setTitle(event.target.value);
                            }}
                        />
                    </div>

                    <div
                        className={cn(
                            'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs',
                            pendingCount > 0
                                ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200',
                        )}
                    >
                        <span className="inline-flex items-start gap-2">
                            {pendingCount > 0 ? (
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : (
                                <FileText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                            <span>
                                {pendingCount > 0
                                    ? `${pendingCount} ${pendingCount === 1 ? 'termo/campo obrigatório está pendente' : 'termos/campos obrigatórios estão pendentes'}. Você pode salvar mesmo assim e completar depois.`
                                    : 'Todos os termos e campos obrigatórios estão preenchidos.'}
                            </span>
                        </span>
                        <span className="font-mono text-[11px] opacity-80">
                            {usedVariables.size} variáveis usadas
                        </span>
                    </div>

                    {contractLocked && (
                        <div
                            role="status"
                            className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200"
                        >
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                                O contrato possui assinatura digital ativa ou concluída e está bloqueado para edição.
                                Você ainda pode visualizar/baixar o PDF e gerenciar a assinatura.
                            </span>
                        </div>
                    )}

                    <div
                        onFocusCapture={() => {
                            draftTouchedRef.current = true;
                        }}
                    >
                        <ContractRichTextEditor
                            value={content}
                            onChange={setContent}
                            showVariablePanel
                            readOnly={contractLocked || !canManage}
                        />
                    </div>

                    {savedContract && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                PDF gerado
                            </span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={!savedContract.pdfUrl || pdfAction !== null}
                                loading={pdfAction === 'view'}
                                leftIcon={
                                    pdfAction === 'view' ? undefined : (
                                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                    )
                                }
                                onClick={() => void handleOpenPdf('view')}
                            >
                                Visualizar / imprimir
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={!savedContract.pdfUrl || pdfAction !== null}
                                loading={pdfAction === 'download'}
                                leftIcon={
                                    pdfAction === 'download' ? undefined : (
                                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                    )
                                }
                                onClick={() => void handleOpenPdf('download')}
                            >
                                Baixar PDF
                            </Button>
                            {signature && (
                                <span className="ml-auto text-[11px] text-slate-500 dark:text-slate-400">
                                    Assinatura:{' '}
                                    {signature.status === 'signed'
                                        ? 'concluída'
                                        : signature.status === 'pending' ||
                                            signature.status === 'partially_signed' ||
                                            signature.status === 'creating'
                                          ? 'em andamento'
                                          : 'disponível para nova solicitação'}
                                </span>
                            )}
                        </div>
                    )}

                    {savedContract && !signatureManageable && (
                        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
                            A assinatura digital não está habilitada neste contrato. Ative a assinatura do paciente e/ou do
                            profissional e salve novamente para solicitar a assinatura.
                        </p>
                    )}
                </main>
            </div>

            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                    Paciente: <strong className="text-slate-700 dark:text-slate-200">{patient.fullName}</strong> • Orçamento nº{' '}
                    {budget.number}
                </span>
                <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Fechar
                    </Button>
                    {canManage && !contractLocked && (
                        <Button
                            type="button"
                            variant="primary"
                            loading={saveMutation.isPending}
                            leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
                            onClick={handleSaveClick}
                        >
                            {savedContract ? 'Salvar e regenerar PDF' : 'Salvar e gerar PDF'}
                        </Button>
                    )}
                    {savedContract && signatureManageable && (
                        <Button
                            type="button"
                            variant="primary"
                            leftIcon={
                                signatureIsBlockingEdit ? (
                                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <FileSignature className="h-4 w-4" aria-hidden="true" />
                                )
                            }
                            onClick={() => setSignatureModalOpen(true)}
                        >
                            {signature ? 'Gerenciar assinatura digital' : 'Solicitar assinatura digital'}
                        </Button>
                    )}
                </div>
            </div>

            <ConfirmDialog
                open={pendingTemplateSelection !== null}
                onClose={() => setPendingTemplateSelection(null)}
                onConfirm={() => {
                    const value = pendingTemplateSelection;
                    setPendingTemplateSelection(null);
                    if (value) void applyTemplateValue(value);
                }}
                title="Substituir conteúdo pelo modelo?"
                description="O título, o conteúdo e as preferências de assinatura do rascunho atual serão substituídos pelo modelo selecionado."
                confirmLabel="Aplicar modelo"
                cancelLabel="Manter rascunho"
                variant="primary"
            />

            <ContractTemplateFormModal
                open={saveAsTemplateOpen}
                onClose={() => setSaveAsTemplateOpen(false)}
                template={null}
                initialDraft={{
                    title,
                    content,
                    allowPatientSignature,
                    allowProfessionalSignature,
                }}
            />

            <ContractTemplatesManagerModal
                open={managerOpen}
                onClose={() => setManagerOpen(false)}
                canManage={canManageTemplates}
            />

            <ConfirmDialog
                open={confirmIssuesOpen}
                onClose={() => setConfirmIssuesOpen(false)}
                onConfirm={() => {
                    setConfirmIssuesOpen(false);
                    void executeSave();
                }}
                title="Termos obrigatórios pendentes"
                description="Alguns campos ou variáveis obrigatórias não foram preenchidos no contrato."
                confirmLabel="Salvar mesmo assim"
                cancelLabel="Voltar e revisar"
                variant="primary"
                loading={saveMutation.isPending}
            >
                <div className="space-y-3">
                    {validation.missingFields.length > 0 && (
                        <div>
                            <p className="font-semibold text-slate-800 dark:text-slate-100">
                                Campos obrigatórios sem preenchimento:
                            </p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                                {validation.missingFields.map((issue) => (
                                    <li key={issue.field}>{issue.label}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {validation.missingVariables.length > 0 && (
                        <div>
                            <p className="font-semibold text-slate-800 dark:text-slate-100">
                                Termos obrigatórios ausentes no texto:
                            </p>
                            <ul className="mt-1 flex flex-wrap gap-1.5">
                                {validation.missingVariables.map((variable) => (
                                    <li
                                        key={variable}
                                        className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                                    >
                                        %{variable}%
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <p className="text-xs">
                        Se continuar, o PDF será gerado com essas pendências em branco ou sem os termos ausentes.
                        Você poderá revisar o contrato depois enquanto não houver assinatura digital.
                    </p>
                </div>
            </ConfirmDialog>

            {signatureTarget && (
                <DocumentSignatureModal
                    open={signatureModalOpen}
                    onClose={() => setSignatureModalOpen(false)}
                    target={signatureTarget}
                    title={`Assinatura digital — ${savedContract?.title ?? 'Contrato de prestação de serviços odontológicos'}`}
                    initialSignature={signature}
                    canManage={canManage}
                    variant="budget_contract"
                />
            )}
        </div>
    );
}

export function BudgetContractModal({ open, onClose, patient, budget, canManage, onSaved }: BudgetContractModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Contrato de prestação de serviços odontológicos"
            description="Revise os dados das partes, edite o contrato e gere o PDF. A assinatura digital é opcional."
            size="full"
            dismissible={false}
        >
            {open && (
                <BudgetContractModalContent
                    key={`${budget.id}-${budget.contract?.updatedAt ?? 'new'}`}
                    open={open}
                    onClose={onClose}
                    patient={patient}
                    budget={budget}
                    canManage={canManage}
                    onSaved={onSaved}
                />
            )}
        </Modal>
    );
}
