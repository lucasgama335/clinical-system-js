import { APP_NAME } from '@/shared/config/appConfig';
import type { SeasonalThemeId } from '@/shared/types/ui';

export type MascotThemeKey = SeasonalThemeId | 'default';

export interface MascotThemeConfig {
    key: MascotThemeKey;
    characterName: string;
    haloStart: string;
    haloEnd: string;
    coatTop: string;
    coatBottom: string;
    shoeColor: string;
    waveStroke: string;
    bubbles: readonly string[];
}

export const MASCOT_THEME_CONFIGS: Record<MascotThemeKey, MascotThemeConfig> = {
    default: {
        key: 'default',
        characterName: `mascote ${APP_NAME}`,
        haloStart: 'var(--color-brand-200)',
        haloEnd: 'var(--color-brand-100)',
        coatTop: 'var(--color-brand-600)',
        coatBottom: 'var(--color-brand-800)',
        shoeColor: 'var(--color-brand-900)',
        waveStroke: 'var(--color-brand-500)',
        bubbles: [
            'Tudo pronto por aqui!',
            'Bom trabalho hoje!',
            'Agenda em dia ✓',
            'Conte comigo!',
        ],
    },
    christmas: {
        key: 'christmas',
        characterName: 'mascote natalino',
        haloStart: '#FECACA',
        haloEnd: '#DCFCE7',
        coatTop: '#DC2626',
        coatBottom: '#991B1B',
        shoeColor: '#1E293B',
        waveStroke: '#F59E0B',
        bubbles: [
            'Boas festas!',
            'Feliz Natal!',
            'Clima natalino por aqui!',
            'Tudo pronto para celebrar!',
        ],
    },
    'new-year': {
        key: 'new-year',
        characterName: 'mascote de Ano Novo',
        haloStart: '#FDE68A',
        haloEnd: '#E0F2FE',
        coatTop: '#F8FAFC',
        coatBottom: '#CBD5E1',
        shoeColor: '#1E293B',
        waveStroke: '#D97706',
        bubbles: [
            'Feliz Ano Novo!',
            'Um ciclo incrível pela frente!',
            'Brindando novas conquistas!',
            'Ano novo, agenda organizada!',
        ],
    },
    carnival: {
        key: 'carnival',
        characterName: 'mascote de Carnaval',
        haloStart: '#F5D0FE',
        haloEnd: '#FEF08A',
        coatTop: '#9333EA',
        coatBottom: '#6B21A8',
        shoeColor: '#BE185D',
        waveStroke: '#EC4899',
        bubbles: [
            'Bom Carnaval!',
            'Ritmo e alegria por aqui!',
            'Energia lá em cima!',
            'Folia com tudo em ordem!',
        ],
    },
    easter: {
        key: 'easter',
        characterName: 'coelhinho de Páscoa',
        haloStart: '#FBCFE8',
        haloEnd: '#DDD6FE',
        coatTop: '#A855F7',
        coatBottom: '#7E22CE',
        shoeColor: '#6D28D9',
        waveStroke: '#EC4899',
        bubbles: [
            'Feliz Páscoa!',
            'Semana doce e produtiva!',
            'Renovação por aqui!',
            'Coelhinho de olho na agenda!',
        ],
    },
    'sao-joao': {
        key: 'sao-joao',
        characterName: 'mascote de São João',
        haloStart: '#FED7AA',
        haloEnd: '#FEF08A',
        coatTop: '#EA580C',
        coatBottom: '#C2410C',
        shoeColor: '#78350F',
        waveStroke: '#F59E0B',
        bubbles: [
            'Viva São João!',
            'Arraiá organizado por aqui!',
            'Olha a agenda, é verdade!',
            'Clima junino no painel!',
        ],
    },
    halloween: {
        key: 'halloween',
        characterName: 'bruxinho de Halloween',
        haloStart: '#DDD6FE',
        haloEnd: '#FED7AA',
        coatTop: '#6D28D9',
        coatBottom: '#3B0764',
        shoeColor: '#1E1B4B',
        waveStroke: '#EA580C',
        bubbles: [
            'Feliz Halloween!',
            'Doces ou agendamentos?',
            'Zero sustos na agenda!',
            'Magia na produtividade!',
        ],
    },
};
