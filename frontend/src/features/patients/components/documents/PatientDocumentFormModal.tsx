import { APP_ROUTES } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import {
    useCreatePatientDocument,
    useUpdatePatientDocument,
} from '@/features/patients/api/patientDocumentsApi';
import {
    fetchPrescriptionMedications,
    useCreatePrescriptionMedication,
    useUpdatePrescriptionMedication,
} from '@/features/patients/api/prescriptionMedicationsApi';
import {
    patientDocumentFormSchema,
    prescriptionItemFormSchema,
    type PatientDocumentFormValues,
} from '@/features/patients/schemas/patientDocumentsSchemas';
import type {
    ApiClinicalEvolutionDepartmentOption,
    ApiPatientDocument,
    PatientDocumentType,
    SavedPrescriptionMedication,
    SavePrescriptionMedicationPayload,
} from '@/features/patients/types';
import {
    buildDocumentFormDefaults,
    DOCUMENT_META_BY_TYPE,
    MEDICAL_CERTIFICATE_PURPOSE_LABELS,
    PRESCRIPTION_KIND_LABELS,
    toSavePatientDocumentPayload,
} from '@/features/patients/utils/patientDocuments';
import {
    buildSavedMedicationKey,
    savedMedicationToFormItem,
    toSavedMedicationPayload,
    type PrescriptionItemFormInput,
} from '@/features/patients/utils/prescriptionMedications';
import { getApiErrorMessage, getApiValidationErrors } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { useAppStore } from '@/shared/stores/appStore';
import { formatCpfMask } from '@/shared/utils/masks';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    BadgeCheck,
    Bookmark,
    BookmarkPlus,
    Building2,
    Loader2,
    Plus,
    Printer,
    Save,
    Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router';
import { SavedMedicationsPickerModal } from './SavedMedicationsPickerModal';

const MAX_PRESCRIPTION_ITEMS = 30;

interface PendingMedicationSave {
    existing: SavedPrescriptionMedication;
    payload: SavePrescriptionMedicationPayload;
}

function isBlankPrescriptionItem(item: PrescriptionItemFormInput | undefined): boolean {
    if (!item) return true;
    return (
        !item.medication.trim() &&
        !item.dosage.trim() &&
        !item.frequency.trim() &&
        !item.duration.trim() &&
        !item.quantity.trim() &&
        !item.instructions.trim()
    );
}

interface PatientDocumentFormModalProps {
    open: boolean;
    patientId: string;
    patientName: string;
    documentType: PatientDocumentType;
    editingDocument: ApiPatientDocument | null;
    departments: readonly ApiClinicalEvolutionDepartmentOption[];
    onClose: () => void;
    onSavedAndPrint?: (doc: ApiPatientDocument) => void | Promise<void>;
}

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function PatientDocumentFormContent({
    patientId,
    patientName,
    documentType,
    editingDocument,
    departments,
    onClose,
    onSavedAndPrint,
}: Omit<PatientDocumentFormModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const createMutation = useCreatePatientDocument(patientId);
    const updateMutation = useUpdatePatientDocument(patientId);
    const createMedicationMutation = useCreatePrescriptionMedication();
    const updateMedicationMutation = useUpdatePrescriptionMedication();
    const [submitAction, setSubmitAction] = useState<'save' | 'print'>('save');
    const [departmentSearch, setDepartmentSearch] = useState('');
    const [savedPickerOpen, setSavedPickerOpen] = useState(false);
    const [pickerMaxSelectable, setPickerMaxSelectable] = useState(MAX_PRESCRIPTION_ITEMS);
    const [savingItemIndex, setSavingItemIndex] = useState<number | null>(null);
    const [pendingMedicationSave, setPendingMedicationSave] =
        useState<PendingMedicationSave | null>(null);
    const resolvedUserCouncil = formatProfessionalCouncilLabel(currentUser);
    const effectiveCouncil =
        editingDocument && editingDocument.professional.id !== currentUser?.id
            ? editingDocument.professional.council
            : (resolvedUserCouncil ?? editingDocument?.professional.council ?? null);
    const meta = DOCUMENT_META_BY_TYPE[documentType];
    const defaultDeptId = departments.length === 1 ? departments[0].id : '';
    const editingDept = editingDocument?.department;
    const departmentOptions: readonly ApiClinicalEvolutionDepartmentOption[] = useMemo(
        () =>
            editingDept?.id && !departments.some((d) => d.id === editingDept.id)
                ? [
                      ...departments,
                      {
                          id: editingDept.id,
                          name: editingDept.name ?? 'Departamento',
                      },
                  ]
                : departments,
        [departments, editingDept],
    );
    const {
        register,
        control,
        handleSubmit,
        setValue,
        setError,
        clearErrors,
        getValues,
        formState: { errors },
    } = useForm<PatientDocumentFormValues>({
        resolver: zodResolver(patientDocumentFormSchema),
        defaultValues: buildDocumentFormDefaults(documentType, editingDocument, defaultDeptId),
    });
    const { fields, append, replace, remove } = useFieldArray({
        control: control as never,
        name: 'items' as never,
    });
    const includeCid = useWatch({ control, name: 'includeCid' as never }) as unknown as boolean;
    const watchedDepartmentId = useWatch({ control, name: 'departmentId' }) ?? '';

    const selectedDepartmentOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!watchedDepartmentId) return null;
        const matched = departmentOptions.find((d) => d.id === watchedDepartmentId);
        if (!matched) return null;
        return {
            id: matched.id,
            label: matched.name,
        };
    }, [departmentOptions, watchedDepartmentId]);

    const filteredDepartmentOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(departmentSearch);
        if (!needle) return [];
        return departmentOptions
            .filter((dept) => normalizeTextForSearch(dept.name).includes(needle))
            .map((dept) => ({
                id: dept.id,
                label: dept.name,
            }));
    }, [departmentOptions, departmentSearch]);

    const isSubmitting = createMutation.isPending || updateMutation.isPending;

    const handleOpenSavedPicker = () => {
        const currentItems = (getValues('items') ?? []) as unknown as PrescriptionItemFormInput[];
        const replaceBlank = currentItems.length === 1 && isBlankPrescriptionItem(currentItems[0]);
        setPickerMaxSelectable(
            Math.max(0, MAX_PRESCRIPTION_ITEMS - (replaceBlank ? 0 : currentItems.length)),
        );
        setSavedPickerOpen(true);
    };

    const handleAddSavedMedications = (medications: SavedPrescriptionMedication[]) => {
        const currentItems = (getValues('items') ?? []) as unknown as PrescriptionItemFormInput[];
        const replaceBlank = currentItems.length === 1 && isBlankPrescriptionItem(currentItems[0]);
        const availableSlots = Math.max(
            0,
            MAX_PRESCRIPTION_ITEMS - (replaceBlank ? 0 : currentItems.length),
        );
        const toAdd = medications.slice(0, availableSlots);
        if (toAdd.length === 0) {
            addToast({
                variant: 'error',
                title: 'Limite de medicamentos atingido',
                description: `Uma receita pode conter no máximo ${MAX_PRESCRIPTION_ITEMS} medicamentos.`,
            });
            return;
        }
        const formItems = toAdd.map(savedMedicationToFormItem) as never;
        if (replaceBlank) {
            replace(formItems);
        } else {
            append(formItems);
        }
        addToast({
            variant: 'success',
            title:
                toAdd.length === 1
                    ? 'Medicamento adicionado'
                    : `${toAdd.length} medicamentos adicionados`,
            description: 'Revise os dados antes de emitir a receita.',
        });
    };

    const handleSavePrescriptionItem = async (index: number) => {
        const rawItem = getValues(`items.${index}` as never) as unknown as
            | PrescriptionItemFormInput
            | undefined;
        clearErrors(`items.${index}` as never);
        const parsed = prescriptionItemFormSchema.safeParse(rawItem ?? {});
        if (!parsed.success) {
            for (const issue of parsed.error.issues) {
                const field = issue.path[0];
                if (typeof field === 'string') {
                    setError(`items.${index}.${field}` as never, {
                        type: 'manual',
                        message: issue.message,
                    });
                }
            }
            addToast({
                variant: 'error',
                title: 'Revise os dados do medicamento',
                description: 'Preencha os campos obrigatórios antes de salvar.',
            });
            return;
        }
        const payload = toSavedMedicationPayload(parsed.data);
        setSavingItemIndex(index);
        try {
            const existingPage = await fetchPrescriptionMedications({
                page: 1,
                limit: 100,
                search: payload.medication.slice(0, 120),
            });
            const key = buildSavedMedicationKey(payload.medication, payload.dosage);
            const existing = existingPage.medications.find(
                (medication) =>
                    buildSavedMedicationKey(medication.medication, medication.dosage) === key,
            );
            if (existing) {
                setPendingMedicationSave({ existing, payload });
                return;
            }
            const saved = await createMedicationMutation.mutateAsync(payload);
            addToast({
                variant: 'success',
                title: 'Medicamento salvo',
                description: `${saved.medication} — ${saved.dosage} está disponível em "Medicamentos salvos".`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar o medicamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            setSavingItemIndex(null);
        }
    };

    const handleConfirmUpdateMedication = async () => {
        if (!pendingMedicationSave) return;
        const { existing, payload } = pendingMedicationSave;
        try {
            await updateMedicationMutation.mutateAsync({
                medicationId: existing.id,
                payload: {
                    ...payload,
                    expectedUpdatedAt: existing.updatedAt,
                },
            });
            addToast({
                variant: 'success',
                title: 'Medicamento salvo atualizado',
                description: `${payload.medication} — ${payload.dosage} foi atualizado na sua biblioteca.`,
            });
            setPendingMedicationSave(null);
        } catch (err) {
            setPendingMedicationSave(null);
            addToast({
                variant: 'error',
                title: 'Não foi possível atualizar o medicamento salvo',
                description: getApiErrorMessage(err),
            });
        }
    };

    const onSubmit = async (values: PatientDocumentFormValues) => {
        const payload = toSavePatientDocumentPayload(values);
        try {
            const saved = editingDocument
                ? await updateMutation.mutateAsync({
                      documentId: editingDocument.id,
                      payload,
                  })
                : await createMutation.mutateAsync(payload);
            addToast({
                variant: 'success',
                title: editingDocument ? 'Documento atualizado' : 'Documento emitido',
                description: `${saved.title} para ${patientName}.`,
            });
            onClose();
            if (submitAction === 'print' && onSavedAndPrint) {
                await onSavedAndPrint(saved);
            }
        } catch (err) {
            const validationErrors = getApiValidationErrors(err);
            for (const item of validationErrors) {
                if (!item.field || !item.message) continue;
                setError(item.field as keyof PatientDocumentFormValues, {
                    type: 'server',
                    message: item.message,
                });
            }
            addToast({
                variant: 'error',
                title: editingDocument
                    ? 'Não foi possível atualizar o documento'
                    : 'Não foi possível emitir o documento',
                description: getApiErrorMessage(err),
            });
        }
    };

    const typedErrors = errors as Record<
        string,
        { message?: string } | Array<Record<string, { message?: string }> | undefined>
    >;
    const fieldError = (name: string): string | undefined => {
        const entry = typedErrors[name];
        if (!entry || Array.isArray(entry)) return undefined;
        return entry.message;
    };
    const rxItemError = (index: number, field: string): string | undefined => {
        const list = typedErrors.items;
        if (!Array.isArray(list)) return undefined;
        return list[index]?.[field]?.message;
    };

    return (
        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <Input
                    id="doc-issued-at"
                    label="Data e hora de emissão"
                    type="datetime-local"
                    requiredMark
                    error={fieldError('issuedAtLocal')}
                    {...register('issuedAtLocal')}
                />
                <div>
                    <input type="hidden" {...register('departmentId')} />
                    <AsyncSearchCombobox
                        label="Departamento / Especialidade"
                        minSearchLength={1}
                        searchValue={departmentSearch}
                        onSearchChange={setDepartmentSearch}
                        selectedOption={selectedDepartmentOption}
                        onSelect={(option) =>
                            setValue('departmentId', option?.id ?? '', {
                                shouldDirty: true,
                                shouldValidate: true,
                            })
                        }
                        options={filteredDepartmentOptions}
                        placeholder="Digite o departamento ou especialidade..."
                        emptyMessage="Nenhum departamento encontrado."
                        error={fieldError('departmentId')}
                        icon={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    />
                </div>
            </div>
            <Input
                id="doc-title"
                label="Título no prontuário"
                placeholder={`Padrão: ${meta.singularLabel}`}
                helperText="Opcional — se vazio, será gerado automaticamente."
                error={fieldError('title')}
                {...register('title')}
            />
            {effectiveCouncil ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <span className="inline-flex items-center gap-2">
                        <BadgeCheck
                            className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                        />
                        <span>
                            Registro profissional automático:{' '}
                            <strong className="font-mono">{effectiveCouncil}</strong>
                        </span>
                    </span>
                    <Link
                        to={`${APP_ROUTES.profile}?tab=professional`}
                        onClick={onClose}
                        className="font-semibold underline underline-offset-2 hover:opacity-80"
                    >
                        Alterar no perfil
                    </Link>
                </div>
            ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    <span>
                        Nenhum registro em conselho cadastrado no seu perfil profissional ainda.
                    </span>
                    <Link
                        to={`${APP_ROUTES.profile}?tab=professional`}
                        onClick={onClose}
                        className="font-semibold underline underline-offset-2 hover:opacity-80"
                    >
                        Configurar em Dados profissionais
                    </Link>
                </div>
            )}
            {documentType === 'medical_certificate' && (
                <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/35">
                    <Select
                        id="doc-purpose"
                        label="Finalidade do atestado"
                        requiredMark
                        error={fieldError('purpose')}
                        {...register('purpose')}
                    >
                        {Object.entries(MEDICAL_CERTIFICATE_PURPOSE_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                                {label}
                            </option>
                        ))}
                    </Select>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Input
                            id="doc-days-off"
                            label="Dias de afastamento"
                            type="number"
                            min={1}
                            max={365}
                            placeholder="Deixe vazio se não houver afastamento"
                            error={fieldError('daysOff')}
                            {...register('daysOff')}
                        />
                        <Input
                            id="doc-start-date"
                            label="Data de início"
                            type="date"
                            requiredMark
                            error={fieldError('startDate')}
                            {...register('startDate')}
                        />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                        <Input
                            id="doc-cid"
                            label="Código CID-10"
                            placeholder="Ex.: J06.9 ou A09"
                            error={fieldError('cidCode')}
                            {...register('cidCode')}
                        />
                        <label className="mt-7 inline-flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand-700"
                                {...register('includeCid')}
                            />
                            <span>
                                Exibir CID-10 no atestado impresso
                                {includeCid && (
                                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                        Requer consentimento do paciente (Res. CFM 1.658/2002).
                                    </span>
                                )}
                            </span>
                        </label>
                    </div>
                    <Textarea
                        id="doc-med-obs"
                        label="Observações clínicas"
                        rows={3}
                        placeholder="Recomendações adicionais ou restrições..."
                        error={fieldError('observations')}
                        {...register('observations')}
                    />
                </div>
            )}
            {documentType === 'prescription' && (
                <div className="space-y-4">
                    <Select
                        id="doc-rx-kind"
                        label="Tipo de receituário"
                        requiredMark
                        error={fieldError('prescriptionKind')}
                        {...register('prescriptionKind')}
                    >
                        {Object.entries(PRESCRIPTION_KIND_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                                {label}
                            </option>
                        ))}
                    </Select>
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                Medicamentos prescritos{' '}
                                <span className="text-red-600 dark:text-red-400">*</span>
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<Bookmark className="h-3.5 w-3.5" aria-hidden="true" />}
                                    onClick={handleOpenSavedPicker}
                                >
                                    Medicamentos salvos
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                                    onClick={() =>
                                        append({
                                            medication: '',
                                            dosage: '',
                                            route: 'Via oral',
                                            frequency: '',
                                            duration: '',
                                            quantity: '',
                                            instructions: '',
                                        } as never)
                                    }
                                >
                                    Adicionar medicamento
                                </Button>
                            </div>
                        </div>
                        {fieldError('items') && (
                            <p
                                role="alert"
                                className="text-xs font-medium text-red-600 dark:text-red-400"
                            >
                                {fieldError('items')}
                            </p>
                        )}
                        {fields.map((field, index) => (
                            <div
                                key={field.id}
                                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/35"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        Item {index + 1}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => void handleSavePrescriptionItem(index)}
                                            disabled={
                                                savingItemIndex !== null ||
                                                updateMedicationMutation.isPending
                                            }
                                            aria-label={`Salvar medicamento ${index + 1} nos medicamentos salvos`}
                                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-60 dark:text-brand-300 dark:hover:bg-brand-950/40 cursor-pointer"
                                        >
                                            {savingItemIndex === index ? (
                                                <Loader2
                                                    className="h-3.5 w-3.5 animate-spin"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <BookmarkPlus
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <span>Salvar</span>
                                        </button>
                                        {fields.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => remove(index)}
                                                aria-label={`Remover medicamento ${index + 1}`}
                                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                                <span>Remover</span>
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <Input
                                        label="Medicamento"
                                        requiredMark
                                        placeholder="Ex.: Dipirona sódica"
                                        error={rxItemError(index, 'medication')}
                                        {...register(`items.${index}.medication` as never)}
                                    />
                                    <Input
                                        label="Dosagem / Concentração"
                                        requiredMark
                                        placeholder="Ex.: 500 mg"
                                        error={rxItemError(index, 'dosage')}
                                        {...register(`items.${index}.dosage` as never)}
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <Input
                                        label="Via"
                                        placeholder="Ex.: Via oral"
                                        error={rxItemError(index, 'route')}
                                        {...register(`items.${index}.route` as never)}
                                    />
                                    <Input
                                        label="Posologia / Frequência"
                                        requiredMark
                                        placeholder="Ex.: 1 cp de 6/6h"
                                        error={rxItemError(index, 'frequency')}
                                        {...register(`items.${index}.frequency` as never)}
                                    />
                                    <Input
                                        label="Duração"
                                        requiredMark
                                        placeholder="Ex.: 5 dias"
                                        error={rxItemError(index, 'duration')}
                                        {...register(`items.${index}.duration` as never)}
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <Input
                                        label="Quantidade"
                                        placeholder="Ex.: 1 caixa (20 cp)"
                                        error={rxItemError(index, 'quantity')}
                                        {...register(`items.${index}.quantity` as never)}
                                    />
                                    <Input
                                        label="Orientações do item"
                                        placeholder="Ex.: Tomar após as refeições"
                                        error={rxItemError(index, 'instructions')}
                                        {...register(`items.${index}.instructions` as never)}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                    <Textarea
                        id="doc-rx-general"
                        label="Orientações gerais da receita"
                        rows={3}
                        placeholder="Recomendações gerais ao paciente..."
                        error={fieldError('generalInstructions')}
                        {...register('generalInstructions')}
                    />
                </div>
            )}
            {documentType === 'attendance_declaration' && (
                <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/35">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <Input
                            id="doc-att-date"
                            label="Data do comparecimento"
                            type="date"
                            requiredMark
                            error={fieldError('attendanceDate')}
                            {...register('attendanceDate')}
                        />
                        <Input
                            id="doc-att-arrival"
                            label="Horário de entrada"
                            type="time"
                            requiredMark
                            error={fieldError('arrivalTime')}
                            {...register('arrivalTime')}
                        />
                        <Input
                            id="doc-att-departure"
                            label="Horário de saída"
                            type="time"
                            requiredMark
                            error={fieldError('departureTime')}
                            {...register('departureTime')}
                        />
                    </div>
                    <Input
                        id="doc-att-reason"
                        label="Motivo / Finalidade"
                        placeholder="Ex.: Consulta médica, realização de exames"
                        error={fieldError('reason')}
                        {...register('reason')}
                    />
                    <Textarea
                        id="doc-att-obs"
                        label="Observações"
                        rows={3}
                        placeholder="Informações complementares opcionais..."
                        error={fieldError('observations')}
                        {...register('observations')}
                    />
                </div>
            )}
            {documentType === 'companion_declaration' && (
                <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/35">
                    <Input
                        id="doc-comp-name"
                        label="Nome completo do acompanhante"
                        requiredMark
                        placeholder="Nome do acompanhante"
                        error={fieldError('companionName')}
                        {...register('companionName')}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Input
                            id="doc-comp-cpf"
                            label="CPF do acompanhante"
                            placeholder="000.000.000-00"
                            error={fieldError('companionCpf')}
                            {...register('companionCpf', {
                                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                                    setValue(
                                        'companionCpf' as never,
                                        formatCpfMask(e.target.value) as never,
                                        { shouldDirty: true },
                                    );
                                },
                            })}
                        />
                        <Input
                            id="doc-comp-rel"
                            label="Vínculo / Parentesco"
                            placeholder="Ex.: Mãe, Cônjuge, Filho(a)"
                            error={fieldError('companionRelationship')}
                            {...register('companionRelationship')}
                        />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <Input
                            id="doc-comp-date"
                            label="Data do acompanhamento"
                            type="date"
                            requiredMark
                            error={fieldError('attendanceDate')}
                            {...register('attendanceDate')}
                        />
                        <Input
                            id="doc-comp-arrival"
                            label="Horário de entrada"
                            type="time"
                            requiredMark
                            error={fieldError('arrivalTime')}
                            {...register('arrivalTime')}
                        />
                        <Input
                            id="doc-comp-departure"
                            label="Horário de saída"
                            type="time"
                            requiredMark
                            error={fieldError('departureTime')}
                            {...register('departureTime')}
                        />
                    </div>
                    <Textarea
                        id="doc-comp-obs"
                        label="Observações"
                        rows={3}
                        placeholder="Informações complementares opcionais..."
                        error={fieldError('observations')}
                        {...register('observations')}
                    />
                </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onClose}>
                    Cancelar
                </Button>
                <Button
                    type="submit"
                    variant="secondary"
                    loading={isSubmitting && submitAction === 'save'}
                    disabled={isSubmitting}
                    leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setSubmitAction('save')}
                >
                    {editingDocument ? 'Salvar alterações' : 'Salvar'}
                </Button>
                <Button
                    type="submit"
                    variant="primary"
                    loading={isSubmitting && submitAction === 'print'}
                    disabled={isSubmitting}
                    leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setSubmitAction('print')}
                >
                    {editingDocument ? 'Salvar e imprimir PDF' : 'Emitir e imprimir PDF'}
                </Button>
            </div>

            {documentType === 'prescription' && (
                <SavedMedicationsPickerModal
                    open={savedPickerOpen}
                    onClose={() => setSavedPickerOpen(false)}
                    onAdd={handleAddSavedMedications}
                    maxSelectable={pickerMaxSelectable}
                />
            )}

            <ConfirmDialog
                open={pendingMedicationSave !== null}
                onClose={() => setPendingMedicationSave(null)}
                onConfirm={() => void handleConfirmUpdateMedication()}
                title="Atualizar medicamento salvo?"
                description={
                    pendingMedicationSave
                        ? `Já existe um medicamento salvo com "${pendingMedicationSave.payload.medication} — ${pendingMedicationSave.payload.dosage}". Deseja substituir os dados salvos pelos preenchidos agora?`
                        : undefined
                }
                confirmLabel="Atualizar"
                loading={updateMedicationMutation.isPending}
                variant="primary"
            />
        </form>
    );
}

export function PatientDocumentFormModal(props: PatientDocumentFormModalProps) {
    const meta = DOCUMENT_META_BY_TYPE[props.documentType];
    const title = props.editingDocument ? `Editar ${meta.singularLabel}` : meta.createLabel;
    return (
        <Modal
            open={props.open}
            onClose={props.onClose}
            title={title}
            description={`Paciente: ${props.patientName}`}
            size="lg"
        >
            {props.open && (
                <PatientDocumentFormContent
                    key={`${props.documentType}:${props.editingDocument?.id ?? 'new'}`}
                    patientId={props.patientId}
                    patientName={props.patientName}
                    documentType={props.documentType}
                    editingDocument={props.editingDocument}
                    departments={props.departments}
                    onClose={props.onClose}
                    onSavedAndPrint={props.onSavedAndPrint}
                />
            )}
        </Modal>
    );
}
