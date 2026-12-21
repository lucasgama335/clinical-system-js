import { useCallback, useState } from 'react';
import { useMyLinkedServiceLocationId } from '../api/queuePanelApi';
import { usePreferredServiceLocation } from './usePreferredServiceLocation';

interface LocationOption {
    id: string;
}

export function useServiceLocationPreference(
    userId: string | null | undefined,
    locations: readonly LocationOption[],
    enabled = true,
) {
    const { data: linkedLocationId } = useMyLinkedServiceLocationId(Boolean(userId) && enabled);
    const [browserLocationId, setBrowserLocationId] = usePreferredServiceLocation(userId);
    const [manualLocationId, setManualLocationId] = useState<string | null>(null);

    const hasLocation = (locationId: string | null | undefined): locationId is string =>
        Boolean(locationId && locations.some((location) => location.id === locationId));

    const fallbackLocationId = hasLocation(browserLocationId)
        ? browserLocationId
        : locations.length === 1
          ? locations[0].id
          : '';
    const primaryLocationId = hasLocation(linkedLocationId)
        ? linkedLocationId
        : fallbackLocationId;
    const selectedLocationId = hasLocation(manualLocationId)
        ? manualLocationId
        : primaryLocationId;

    const selectLocation = useCallback(
        (locationId: string | null) => {
            setManualLocationId(locationId || null);
            setBrowserLocationId(locationId || null);
        },
        [setBrowserLocationId],
    );

    return { selectedLocationId, selectLocation } as const;
}
