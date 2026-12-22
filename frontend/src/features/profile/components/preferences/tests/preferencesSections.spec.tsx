import { resetGlobalStores } from '@/test/testUtils';
import { useAppStore } from '@/shared/stores/appStore';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AccessibilitySection } from '../AccessibilitySection';
import { AppearanceSection } from '../AppearanceSection';
import { SidebarPreferencesSection } from '../SidebarPreferencesSection';

describe('[UNIT TEST]: seções de aparência, navegação e acessibilidade', () => {
    beforeEach(() => {
        resetGlobalStores();
    });

    afterEach(() => {
        resetGlobalStores();
    });

    it('aplica e seleciona os temas claro, escuro e sistema', () => {
        render(<AppearanceSection />);

        const dark = screen.getByRole('button', { name: /Escuro/ });
        expect(dark).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(dark);
        expect(useAppStore.getState().theme).toBe('dark');
        expect(dark).toHaveAttribute('aria-pressed', 'true');

        const system = screen.getByRole('button', { name: /Sistema/ });
        fireEvent.click(system);
        expect(useAppStore.getState().theme).toBe('system');
        expect(system).toHaveAttribute('aria-pressed', 'true');
    });

    it('altera formato e cor da barra lateral, atualiza a prévia e restaura o padrão', () => {
        render(<SidebarPreferencesSection />);

        expect(screen.getByText('Flutuante · Cor primária')).toBeInTheDocument();
        const reset = screen.getByRole('button', { name: 'Restaurar padrão' });
        expect(reset).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: /^Acoplada/ }));
        expect(useAppStore.getState().sidebarVariant).toBe('docked');
        expect(screen.getByText('Acoplada · Cor primária')).toBeInTheDocument();
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Barra lateral acoplada',
        });

        fireEvent.click(screen.getByRole('button', { name: /^Neutra/ }));
        expect(useAppStore.getState().sidebarColorScheme).toBe('neutral');
        expect(screen.getByText('Acoplada · Neutra')).toBeInTheDocument();
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Barra lateral neutra',
        });
        expect(reset).toBeEnabled();

        fireEvent.click(reset);
        expect(useAppStore.getState().sidebarVariant).toBe('floating');
        expect(useAppStore.getState().sidebarColorScheme).toBe('primary');
        expect(screen.getByText('Flutuante · Cor primária')).toBeInTheDocument();
        expect(reset).toBeDisabled();
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Estilo da barra lateral restaurado',
        });
    });

    it('usa cor neutra automática na prévia quando o tema está escuro', () => {
        useAppStore.setState({ theme: 'dark' });
        render(<SidebarPreferencesSection />);

        expect(screen.getByText('Flutuante · Neutra')).toBeInTheDocument();
        expect(
            screen.getByText(/No modo escuro, a barra lateral usa automaticamente/),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Cor primária/ })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
    });

    it('alterna a redução de animações e atualiza o toast', () => {
        render(<AccessibilitySection />);

        const toggle = screen.getByRole('switch', {
            name: 'Reduzir animações de transição',
        });
        expect(toggle).toHaveAttribute('aria-checked', 'false');

        fireEvent.click(toggle);

        expect(useAppStore.getState().reducedMotion).toBe(true);
        expect(toggle).toHaveAttribute('aria-checked', 'true');
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            title: 'Animações reduzidas',
        });
    });
});
