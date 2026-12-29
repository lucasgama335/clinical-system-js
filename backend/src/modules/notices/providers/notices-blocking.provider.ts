import type { INoticesRepository } from '../notices.repository';

export interface INoticesBlockingProvider {
    hasPendingBlockingNotice(userId: string): Promise<boolean>;
}

export class NoticesBlockingProvider implements INoticesBlockingProvider {
    constructor(private readonly noticesRepository: Pick<INoticesRepository, 'hasPendingBlockingNotice'>) {}

    async hasPendingBlockingNotice(userId: string): Promise<boolean> {
        return this.noticesRepository.hasPendingBlockingNotice(userId);
    }
}
