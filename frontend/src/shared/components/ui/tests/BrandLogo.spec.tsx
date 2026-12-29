import { APP_NAME, APP_NAME_INITIAL } from '@/shared/config/appConfig';
import { BRAND_LOGO_ALT, getBrandLogoSrc } from '@/shared/config/branding';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrandLogo } from '../BrandLogo';

vi.mock('@/shared/config/branding', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/shared/config/branding')>();
    return {
        ...actual,
        getBrandLogoSrc: vi.fn(),
    };
});

const mockedGetBrandLogoSrc = vi.mocked(getBrandLogoSrc);

describe('[UNIT TEST]: Logo estático da clínica com fallback', () => {
    beforeEach(() => {
        mockedGetBrandLogoSrc.mockReturnValue(null);
    });

    it('mantém o visual atual (inicial + nome) quando não há imagem disponível', () => {
        render(<BrandLogo />);

        expect(screen.getByText(APP_NAME)).toBeInTheDocument();
        expect(screen.getByText(APP_NAME_INITIAL)).toBeInTheDocument();
        expect(screen.queryByRole('img', { name: BRAND_LOGO_ALT })).not.toBeInTheDocument();
    });

    it('renderiza o logo completo quando a imagem está disponível', () => {
        mockedGetBrandLogoSrc.mockImplementation((variant) =>
            variant === 'full' ? '/assets/brand/logo.svg' : null,
        );

        render(<BrandLogo tone="dark" />);

        const image = screen.getByRole('img', { name: BRAND_LOGO_ALT });
        expect(image).toHaveAttribute('src', '/assets/brand/logo.svg');
        expect(mockedGetBrandLogoSrc).toHaveBeenCalledWith('full', 'dark');
        expect(screen.queryByText(APP_NAME_INITIAL)).not.toBeInTheDocument();
        expect(screen.queryByText(APP_NAME)).not.toBeInTheDocument();
    });

    it('usa o símbolo compacto com o nome quando só existe logo-mark', () => {
        mockedGetBrandLogoSrc.mockImplementation((variant) =>
            variant === 'mark' ? '/assets/brand/logo-mark.svg' : null,
        );

        const { container } = render(<BrandLogo />);
        const image = container.querySelector('img');

        expect(image).toHaveAttribute('src', '/assets/brand/logo-mark.svg');
        expect(image).toHaveAttribute('alt', '');
        expect(screen.getByText(APP_NAME)).toBeInTheDocument();
        expect(screen.queryByText(APP_NAME_INITIAL)).not.toBeInTheDocument();

        render(<BrandLogo variant="mark" />);
        expect(screen.getByRole('img', { name: BRAND_LOGO_ALT })).toHaveAttribute(
            'src',
            '/assets/brand/logo-mark.svg',
        );
    });

    it('mantém o fallback de inicial nos espaços compactos quando só existe o logo completo', () => {
        mockedGetBrandLogoSrc.mockImplementation((variant, tone) =>
            variant === 'full' && tone === 'light' ? '/assets/brand/logo.png' : null,
        );

        render(<BrandLogo variant="mark" />);

        expect(screen.getByRole('img', { name: BRAND_LOGO_ALT })).toHaveTextContent(APP_NAME_INITIAL);
        expect(screen.queryByText(APP_NAME)).not.toBeInTheDocument();
    });
});
