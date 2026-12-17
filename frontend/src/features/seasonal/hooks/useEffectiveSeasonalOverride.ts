import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useAppStore } from '@/shared/stores/appStore';
import type { SeasonalOverrideMode } from '@/shared/types/ui';

export function useEffectiveSeasonalOverride(): SeasonalOverrideMode {
    const { data: currentUser } = useCurrentUser();
    const seasonalPreviewOverride = useAppStore((s) => s.seasonalPreviewOverride) || 'auto';
    return currentUser?.isSuperUser ? seasonalPreviewOverride : 'auto';
}
