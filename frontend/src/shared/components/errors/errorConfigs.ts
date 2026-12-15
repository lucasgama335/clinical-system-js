export type ErrorCode = '401' | '403' | '404' | '500' | '503';

export interface ErrorPageConfig {
    code: ErrorCode;
    shortLabel: string;
    title: string;
    description: string;
    guidance: string;
    primaryAction: 'login' | 'home' | 'retry';
}

export const ERROR_PAGE_CONFIGS: Record<ErrorCode, ErrorPageConfig> = {
    '401': {
        code: '401',
        shortLabel: '401 Não autenticado',
        title: 'Sessão expirada ou não autenticada',
        description:
            'Sua sessão expirou ou você ainda não entrou na plataforma para acessar este recurso.',
        guidance:
            'Faça login novamente com suas credenciais corporativas para retomar de onde parou com segurança.',
        primaryAction: 'login',
    },
    '403': {
        code: '403',
        shortLabel: '403 Acesso negado',
        title: 'Você não tem permissão para esta área',
        description:
            'Seu perfil de acesso atual não possui autorização para visualizar ou executar esta operação.',
        guidance:
            'Caso precise de acesso a este módulo, solicite a liberação ao administrador do seu departamento.',
        primaryAction: 'home',
    },
    '404': {
        code: '404',
        shortLabel: '404 Não encontrada',
        title: 'Página não encontrada',
        description:
            'O endereço que você tentou acessar não existe, foi movido ou pode ter sido digitado incorretamente.',
        guidance:
            'Verifique a URL informada ou retorne ao painel principal para continuar navegando.',
        primaryAction: 'home',
    },
    '500': {
        code: '500',
        shortLabel: '500 Erro interno',
        title: 'Algo deu errado no servidor',
        description:
            'Ocorreu uma falha inesperada ao processar sua solicitação. Nossa equipe já pode analisar este evento.',
        guidance:
            'Tente recarregar a operação em alguns instantes. Se o problema persistir, acione o suporte técnico.',
        primaryAction: 'retry',
    },
    '503': {
        code: '503',
        shortLabel: '503 Indisponível',
        title: 'Serviço temporariamente indisponível',
        description:
            'A plataforma está passando por uma manutenção programada ou enfrentando alta demanda momentânea.',
        guidance:
            'Aguarde alguns minutos e tente novamente. Seus dados permanecem seguros e nenhuma informação foi perdida.',
        primaryAction: 'retry',
    },
};

export const ERROR_CODE_LIST: readonly ErrorCode[] = ['401', '403', '404', '500', '503'];
