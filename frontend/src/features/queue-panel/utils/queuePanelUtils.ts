import { CLINIC_ADDRESS, CLINIC_NAME } from '@/shared/config/appConfig';
import type {
    ApiQueueTicket,
    QueueTicketPriority,
    QueueTicketStatus,
    ServiceLocationKind,
    TvPatientDisplayMode,
    TvPanelNestedConfig,
} from '../types';

export const CLINIC_TIMEZONE = 'America/Sao_Paulo';

export const SERVICE_LOCATION_KIND_LABELS: Record<ServiceLocationKind, string> = {
    office: 'Consultório',
    counter: 'Guichê',
    exam_room: 'Sala de Exames',
    triage: 'Triagem',
    procedure_room: 'Sala de Procedimentos',
};

export const QUEUE_PRIORITY_LABELS: Record<QueueTicketPriority, string> = {
    normal: 'Normal',
    priority: 'Preferencial',
    urgent: 'Urgente',
};

export const QUEUE_PRIORITY_BADGE_CLASSES: Record<QueueTicketPriority, string> = {
    normal: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
    priority:
        'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    urgent: 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
};

export const QUEUE_STATUS_LABELS: Record<QueueTicketStatus, string> = {
    waiting: 'Aguardando',
    called: 'Chamada na TV',
    in_service: 'Em atendimento',
    completed: 'Concluída',
    no_show: 'Não compareceu',
    cancelled: 'Cancelada',
};

export const QUEUE_STATUS_BADGE_CLASSES: Record<QueueTicketStatus, string> = {
    waiting:
        'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200',
    called: 'border-violet-200 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200',
    in_service:
        'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
    completed:
        'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    no_show:
        'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    cancelled:
        'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
};

export const TV_PATIENT_DISPLAY_MODE_LABELS: Record<TvPatientDisplayMode, string> = {
    ticket_only: 'Somente senha',
    initials: 'Senha + iniciais',
    first_name_initial: 'Primeiro nome + inicial',
    full_name: 'Nome completo',
};

export const TV_PATIENT_DISPLAY_MODE_HINTS: Record<TvPatientDisplayMode, string> = {
    ticket_only: 'Exibe apenas a senha e o local (ex.: P-004 → Consultório 03).',
    initials: 'Exibe senha + iniciais (ex.: N-012 · M. S. O.).',
    first_name_initial: 'Exibe primeiro nome + inicial do sobrenome (ex.: N-012 · Maria S.).',
    full_name: 'Exibe o nome completo do paciente (opt-in explícito por painel).',
};

const clinicTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: CLINIC_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
});

const clinicTimeWithSecondsFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: CLINIC_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

const clinicDateFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: CLINIC_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
});

const clinicWeekdayFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: CLINIC_TIMEZONE,
    weekday: 'long',
});

export function formatClinicTime(value: string | number | Date, withSeconds = false): string {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '--:--';
    return (withSeconds ? clinicTimeWithSecondsFormatter : clinicTimeFormatter).format(date);
}

export function formatClinicDate(value: string | number | Date): string {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [year, month, day] = value.split('-');
        return `${day}/${month}/${year}`;
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return clinicDateFormatter.format(date);
}

export function formatClinicWeekday(value: string | number | Date): string {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const label = clinicWeekdayFormatter.format(date);
    return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatClinicDateTime(value: string | number | Date): string {
    return `${formatClinicDate(value)} ${formatClinicTime(value)}`;
}

export function buildPatientAnnouncement(call: {
    ticketCode: string;
    locationName: string | null;
    isRecall: boolean;
}): string {
    const spokenCode = call.ticketCode.replace('-', ' ');
    const prefix = call.isRecall ? 'Rechamada. ' : '';
    const destination = call.locationName ? ` Dirija-se para ${call.locationName}.` : '';
    return `${prefix}Senha ${spokenCode}.${destination}`;
}

export function buildAnnouncementQueueInput(
    panel: TvPanelNestedConfig,
    call: { ticketCode: string; locationName: string | null; isRecall: boolean },
): { panel: TvPanelNestedConfig; spokenText: string } {
    return { panel, spokenText: buildPatientAnnouncement(call) };
}

let activeTicketPrintIframe: HTMLIFrameElement | null = null;
let activeTicketCleanupTimer: number | null = null;

function cleanupTicketPrintIframe(): void {
    if (activeTicketCleanupTimer !== null) {
        window.clearTimeout(activeTicketCleanupTimer);
        activeTicketCleanupTimer = null;
    }
    if (activeTicketPrintIframe) {
        activeTicketPrintIframe.remove();
        activeTicketPrintIframe = null;
    }
}

function escapePrintHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

export function printQueueTicket(
    ticket: Pick<ApiQueueTicket, 'ticketCode' | 'patientNameSnapshot' | 'priority'> & {
        createdAt?: string | null;
        locationName?: string | null;
    },
): Promise<void> {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || typeof window.document === 'undefined') {
            reject(new Error('Ambiente sem suporte à impressão.'));
            return;
        }
        cleanupTicketPrintIframe();
        const clinicName = CLINIC_NAME;
        const issuedAt = formatClinicDateTime(ticket.createdAt || new Date());
        const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>Senha ${escapePrintHtml(ticket.ticketCode)}</title>
<style>
@page { size: 80mm auto; margin: 4mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #0f172a; text-align: center; }
.clinic { font-size: 13px; font-weight: 700; }
.clinic-address { font-size: 9px; color: #475569; margin-top: 1px; }
.title { font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: #475569; margin-top: 2px; }
.code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 46px; font-weight: 800; letter-spacing: .04em; margin: 14px 0 4px; }
.priority { display: inline-block; border: 1px solid #334155; border-radius: 4px; padding: 2px 8px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
.patient { font-size: 13px; font-weight: 600; margin-top: 12px; }
.meta { font-size: 10px; color: #475569; margin-top: 8px; line-height: 1.5; }
.hint { margin-top: 14px; padding-top: 8px; border-top: 1px dashed #94a3b8; font-size: 10px; color: #334155; }
</style>
</head>
<body>
<div class="clinic">${escapePrintHtml(clinicName)}</div>
<div class="clinic-address">${escapePrintHtml(CLINIC_ADDRESS)}</div>
<div class="title">Senha de atendimento</div>
<div class="code">${escapePrintHtml(ticket.ticketCode)}</div>
<div class="priority">${escapePrintHtml(QUEUE_PRIORITY_LABELS[ticket.priority])}</div>
${ticket.patientNameSnapshot ? `<div class="patient">${escapePrintHtml(ticket.patientNameSnapshot)}</div>` : ''}
<div class="meta">
    Emitida em ${escapePrintHtml(issuedAt)}<br />
    ${ticket.locationName ? `Local: ${escapePrintHtml(ticket.locationName)}` : 'Aguarde chamada no painel de TV'}
</div>
<div class="hint">Acompanhe a TV e dirija-se ao local quando sua senha for chamada.</div>
</body>
</html>`;
        const iframe = window.document.createElement('iframe');
        iframe.setAttribute('aria-hidden', 'true');
        iframe.tabIndex = -1;
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.style.visibility = 'hidden';
        activeTicketPrintIframe = iframe;
        iframe.onload = () => {
            const printWindow = iframe.contentWindow;
            if (!printWindow) {
                cleanupTicketPrintIframe();
                reject(new Error('Não foi possível abrir a janela de impressão.'));
                return;
            }
            printWindow.addEventListener('afterprint', cleanupTicketPrintIframe);
            activeTicketCleanupTimer = window.setTimeout(cleanupTicketPrintIframe, 60_000);
            try {
                printWindow.focus();
                printWindow.print();
                resolve();
            } catch (error) {
                cleanupTicketPrintIframe();
                reject(error instanceof Error ? error : new Error('Falha ao iniciar a impressão.'));
            }
        };
        iframe.srcdoc = html;
        window.document.body.appendChild(iframe);
    });
}
