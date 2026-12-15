import type { ApiUser } from '../types';

export function formatUserFullName(user: Pick<ApiUser, 'firstName' | 'lastName'>): string {
    return `${user.firstName} ${user.lastName}`.trim();
}

export function stringSetsAreEqual(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) return false;
    const setB = new Set(b);
    return a.every((item) => setB.has(item));
}
