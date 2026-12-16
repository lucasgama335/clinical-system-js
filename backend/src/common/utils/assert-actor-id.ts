import { AppError } from '@/common/exceptions/AppError';

export function assertActorId(actorId: string): void {
    if (!actorId || actorId.trim().length === 0) {
        throw new AppError('Usuário não autenticado.', 401);
    }
}
