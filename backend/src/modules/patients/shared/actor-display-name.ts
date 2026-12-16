import { TransactionClient } from '@/database';

export const MAX_PATIENT_ACTOR_NAME_LENGTH = 200;

export interface ActorNameLookupRepository {
    findById(id: string, db?: TransactionClient): Promise<{ firstName: string; lastName: string } | null>;
}

export function truncateText(value: string, maxLength: number): string {
    const trimmed = value.trim();
    return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 3)}...` : trimmed;
}

export async function resolveActorDisplayName(
    usersRepository: ActorNameLookupRepository | undefined,
    actorId: string | null,
    options?: { explicitActorName?: string | null; tx?: TransactionClient },
): Promise<string | null> {
    if (options?.explicitActorName !== undefined) {
        const trimmed = options.explicitActorName?.trim();
        return trimmed ? truncateText(trimmed, MAX_PATIENT_ACTOR_NAME_LENGTH) : null;
    }
    if (!actorId || !usersRepository) {
        return null;
    }
    const actor = await usersRepository.findById(actorId, options?.tx);
    if (!actor) {
        return null;
    }
    const fullName = [actor.firstName, actor.lastName].filter(Boolean).join(' ').trim();
    return fullName ? truncateText(fullName, MAX_PATIENT_ACTOR_NAME_LENGTH) : null;
}
