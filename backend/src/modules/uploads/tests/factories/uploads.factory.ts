import type { UploadRecord } from '../../types/uploads.types';

export const UPLOAD_UUID = '11111111-1111-4111-8111-111111111111';
export const OTHER_UPLOAD_UUID = '22222222-2222-4222-8222-222222222222';
export const ACTOR_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const OTHER_ACTOR_UUID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const PATIENT_UUID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

export function makeUploadRecord(override: Partial<UploadRecord> = {}): UploadRecord {
    const now = new Date();
    return {
        id: UPLOAD_UUID,
        purpose: 'user_avatar',
        status: 'pending',
        storageDriver: 'local',
        storageKey: 'user_avatar/2026/12/object.png',
        originalFilename: 'avatar.png',
        mimeType: 'image/png',
        sizeBytes: 128,
        sha256: null,
        uploadedById: ACTOR_UUID,
        ownerEntityType: null,
        ownerEntityId: null,
        expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
        claimedAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        ...override,
    };
}
