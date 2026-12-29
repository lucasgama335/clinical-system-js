import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiAppointment } from '../../types';
import {
    addDaysIso,
    addMinutesToTime,
    addMonthsIso,
    APPOINTMENT_STATUS_LABELS,
    APPOINTMENT_TYPE_LABELS,
    buildClinicIsoTimestamp,
    findOverlappingAppointmentIds,
    getDefaultAppointmentSlot,
    formatAttendanceDuration,
    formatClinicTimeFromIso,
    formatDayHeading,
    formatDurationLabel,
    formatMonthHeading,
    formatWeekRangeHeading,
    fromDateTimeLocalInputValue,
    getDurationMinutes,
    getMonthCalendarCells,
    getMonthCalendarRange,
    getWeekDays,
    loadFavoriteProfessionalIds,
    parseIsoDate,
    saveFavoriteProfessionalIds,
    timeToMinutes,
    toIsoDate,
} from '../scheduleUtils';

function makeAppointment(id: string, overrides: Partial<ApiAppointment> = {}): ApiAppointment {
    return {
        id,
        status: 'scheduled',
        date: '2024-03-05',
        startTime: '09:00',
        endTime: '10:00',
        professionalId: 'p1',
        ...overrides,
    } as unknown as ApiAppointment;
}

describe('[UNIT TEST]: utilitários de agenda', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    it('converte datas ISO civis sem deslocamento de fuso', () => {
        expect(toIsoDate(new Date(2024, 2, 5, 12))).toBe('2024-03-05');
        const parsed = parseIsoDate('2024-03-05');
        expect(parsed.getFullYear()).toBe(2024);
        expect(parsed.getMonth()).toBe(2);
        expect(parsed.getDate()).toBe(5);
        expect(toIsoDate(parseIsoDate('2024-03-05'))).toBe('2024-03-05');
        expect(parseIsoDate('invalida')).toBeInstanceOf(Date);
    });

    it('soma dias e meses preservando o calendário', () => {
        expect(addDaysIso('2024-02-28', 2)).toBe('2024-03-01');
        expect(addDaysIso('2024-03-01', -1)).toBe('2024-02-29');
        expect(addMonthsIso('2024-01-31', 1)).toBe('2024-02-01');
        expect(addMonthsIso('2024-01-15', -1)).toBe('2023-12-01');
    });

    it('monta timestamp clínico no fuso de São Paulo', () => {
        expect(buildClinicIsoTimestamp('2024-03-05', '09:30')).toBe(
            '2024-03-05T09:30:00.000-03:00',
        );
    });

    it('sugere próximo horário futuro de 30 em 30 minutos ao criar agendamento hoje', () => {
        const now = new Date('2026-12-29T17:07:00.000Z'); // 14:07 em São Paulo
        expect(getDefaultAppointmentSlot('2026-12-29', now)).toEqual({
            date: '2026-12-29',
            startTime: '14:30',
        });

        const exactHalfHour = new Date('2026-12-29T17:30:00.000Z'); // 14:30 em São Paulo
        expect(getDefaultAppointmentSlot('2026-12-29', exactHalfHour)).toEqual({
            date: '2026-12-29',
            startTime: '15:00',
        });
    });

    it('mantém 09:00 em datas futuras e avança para o dia seguinte no fim do dia', () => {
        const now = new Date('2026-12-29T17:07:00.000Z');
        expect(getDefaultAppointmentSlot('2026-12-30', now)).toEqual({
            date: '2026-12-30',
            startTime: '09:00',
        });

        const lateNight = new Date('2026-12-30T02:50:00.000Z'); // 23:50 em São Paulo
        expect(getDefaultAppointmentSlot('2026-12-29', lateNight)).toEqual({
            date: '2026-12-30',
            startTime: '09:00',
        });
    });

    it('converte valores de datetime-local', () => {
        const iso = fromDateTimeLocalInputValue('2024-03-05T12:30');
        expect(iso).toBeDefined();
        expect(new Date(iso as string).getTime()).toBe(new Date('2024-03-05T12:30').getTime());
        expect(fromDateTimeLocalInputValue('')).toBeUndefined();
        expect(fromDateTimeLocalInputValue('invalido')).toBeUndefined();
    });

    it('converte horários em minutos', () => {
        expect(timeToMinutes('08:30')).toBe(510);
        expect(timeToMinutes('00:00')).toBe(0);
        expect(timeToMinutes('invalido')).toBe(0);
    });

    it('soma minutos a um horário respeitando os limites do dia', () => {
        expect(addMinutesToTime('09:00', 45)).toBe('09:45');
        expect(addMinutesToTime('23:50', 30)).toBe('23:59');
        expect(addMinutesToTime('00:10', -30)).toBe('00:00');
    });

    it('calcula a duração entre horários', () => {
        expect(getDurationMinutes('09:00', '09:45')).toBe(45);
        expect(getDurationMinutes('10:00', '09:00')).toBe(0);
    });

    it('formata durações de atendimento e consulta', () => {
        expect(formatDurationLabel(0)).toBe('—');
        expect(formatDurationLabel(-10)).toBe('—');
        expect(formatDurationLabel(45)).toBe('45 min');
        expect(formatDurationLabel(60)).toBe('1h');
        expect(formatDurationLabel(75)).toBe('1h15');

        expect(formatAttendanceDuration(-5)).toBe('0s');
        expect(formatAttendanceDuration(45)).toBe('45s');
        expect(formatAttendanceDuration(60)).toBe('1 min');
        expect(formatAttendanceDuration(65)).toBe('1m 05s');
        expect(formatAttendanceDuration(3600)).toBe('1h');
        expect(formatAttendanceDuration(3660)).toBe('1h 01m');
        expect(formatAttendanceDuration(3665)).toBe('1h 01m 05s');
    });

    it('formata horário clínico a partir de ISO', () => {
        expect(formatClinicTimeFromIso('2024-03-05T15:30:00.000Z')).toBe('12:30');
        expect(formatClinicTimeFromIso(null)).toBeNull();
        expect(formatClinicTimeFromIso('invalido')).toBeNull();
    });

    it('gera os sete dias da semana a partir de segunda-feira', () => {
        const days = getWeekDays('2024-03-06');
        expect(days).toHaveLength(7);
        expect(days[0]).toMatchObject({ iso: '2024-03-04', dayShort: 'Seg' });
        expect(days[6]).toMatchObject({ iso: '2024-03-10', dayShort: 'Dom' });
        expect(days.every((day) => day.isToday === false)).toBe(true);
    });

    it('gera as células do calendário mensal incluindo bordas', () => {
        const february = getMonthCalendarCells('2024-02-15');
        expect(february).toHaveLength(35);
        expect(february[0]).toMatchObject({ iso: '2024-01-29', inCurrentMonth: false });
        expect(february[february.length - 1]).toMatchObject({
            iso: '2024-03-03',
            inCurrentMonth: false,
        });
        expect(february.filter((cell) => cell.inCurrentMonth)).toHaveLength(29);
        expect(getMonthCalendarRange('2024-02-15')).toEqual({
            startDate: '2024-01-29',
            endDate: '2024-03-03',
        });

        const september = getMonthCalendarCells('2024-09-01');
        expect(september).toHaveLength(42);
        expect(september[0].iso).toBe('2024-08-26');
        expect(september.filter((cell) => cell.inCurrentMonth)).toHaveLength(30);
    });

    it('formata cabeçalhos de dia, semana e mês', () => {
        const dayHeading = formatDayHeading('2024-03-05');
        expect(dayHeading.startsWith('Terça-feira')).toBe(true);
        expect(dayHeading).toContain('março');
        expect(dayHeading).toContain('2024');

        const monthHeading = formatMonthHeading('2024-03-05');
        expect(monthHeading).toBe('Março de 2024');

        const weekHeading = formatWeekRangeHeading('2024-03-06');
        expect(weekHeading).toContain('04');
        expect(weekHeading).toContain('10');
        expect(weekHeading).toContain('2024');
    });

    it('identifica agendamentos sobrepostos no mesmo dia e profissional', () => {
        const overlapping = findOverlappingAppointmentIds([
            makeAppointment('a', { startTime: '09:00', endTime: '10:00' }),
            makeAppointment('b', { startTime: '09:30', endTime: '10:30' }),
            makeAppointment('c', { startTime: '10:30', endTime: '11:00' }),
        ]);
        expect([...overlapping].sort()).toEqual(['a', 'b']);
    });

    it('não considera conflitos entre profissionais, dias ou status inativos', () => {
        const ids = findOverlappingAppointmentIds([
            makeAppointment('a', { professionalId: 'p1' }),
            makeAppointment('b', { professionalId: 'p2' }),
            makeAppointment('c', { date: '2024-03-06' }),
            makeAppointment('d', { status: 'cancelled' }),
            makeAppointment('e', { status: 'no_show' }),
            makeAppointment('f', { status: 'waitlist' }),
        ]);
        expect(ids.size).toBe(0);
    });

    it('trata intervalos adjacentes como não sobrepostos', () => {
        const ids = findOverlappingAppointmentIds([
            makeAppointment('a', { startTime: '09:00', endTime: '10:00' }),
            makeAppointment('b', { startTime: '10:00', endTime: '11:00' }),
        ]);
        expect(ids.size).toBe(0);
    });

    it('persiste profissionais favoritos por usuário', () => {
        expect(loadFavoriteProfessionalIds('')).toEqual([]);
        expect(loadFavoriteProfessionalIds('u1')).toEqual([]);

        saveFavoriteProfessionalIds('', ['p1']);
        saveFavoriteProfessionalIds('u1', ['p1', 'p2']);
        expect(loadFavoriteProfessionalIds('u1')).toEqual(['p1', 'p2']);
    });

    it('ignora dados inválidos nos favoritos persistidos', () => {
        window.localStorage.setItem(
            'vertice-schedule-favorite-professionals-v1:u1',
            JSON.stringify(['p1', 42, null, 'p2']),
        );
        expect(loadFavoriteProfessionalIds('u1')).toEqual(['p1', 'p2']);

        window.localStorage.setItem(
            'vertice-schedule-favorite-professionals-v1:u2',
            '{json-invalido',
        );
        expect(loadFavoriteProfessionalIds('u2')).toEqual([]);

        window.localStorage.setItem(
            'vertice-schedule-favorite-professionals-v1:u3',
            JSON.stringify({ not: 'array' }),
        );
        expect(loadFavoriteProfessionalIds('u3')).toEqual([]);
    });

    it('expõe dicionários de status e tipo', () => {
        expect(APPOINTMENT_STATUS_LABELS.completed).toBe('Atendido');
        expect(APPOINTMENT_TYPE_LABELS.authorized_follow_up).toBe('Retorno Autorizado');
    });
});
