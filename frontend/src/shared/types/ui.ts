export type ThemeMode = 'light' | 'dark' | 'system';
export type SidebarVariant = 'floating' | 'docked';
export type SidebarColorScheme = 'neutral' | 'primary';
export type SeasonalThemeId =
    'new-year' | 'carnival' | 'easter' | 'sao-joao' | 'halloween' | 'christmas';
export type SeasonalOverrideMode = 'auto' | SeasonalThemeId;
export type ToastVariant = 'success' | 'error' | 'warning' | 'info';
export interface ToastAction {
    label: string;
    onClick: () => void;
}
export interface ToastItem {
    id: string;
    title: string;
    description?: string;
    variant: ToastVariant;
    action?: ToastAction;
}
