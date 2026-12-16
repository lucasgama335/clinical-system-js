import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientClinicalProfileController } from '../clinical-profile/patient-clinical-profile.controller';
import { PatientClinicalProfileService } from '../clinical-profile/patient-clinical-profile.service';

describe('[UNIT TEST]: Perfil Clínico Fixo - Controller', () => {
    let mockClinicalProfileService: {
        show: ReturnType<typeof vi.fn>;
        upsert: ReturnType<typeof vi.fn>;
    };
    let controller: PatientClinicalProfileController;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;

    beforeEach(() => {
        mockClinicalProfileService = {
            show: vi.fn(),
            upsert: vi.fn(),
        };

        controller = new PatientClinicalProfileController(mockClinicalProfileService as unknown as PatientClinicalProfileService);

        mockReq = {
            params: { id: 'patient-123' },
            body: {},
            user: { id: 'actor-456' },
        };

        mockRes = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
        };
    });

    it('show: deve repassar patientId e actorId, definir Cache-Control: no-store e retornar 200 com { clinicalProfile }', async () => {
        const fakeProfile = {
            id: null,
            patientId: 'patient-123',
            exists: false,
            allergies: [],
        };
        mockClinicalProfileService.show.mockResolvedValue(fakeProfile);

        await controller.show(mockReq as Request, mockRes as Response);

        expect(mockClinicalProfileService.show).toHaveBeenCalledWith('patient-123', 'actor-456');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ clinicalProfile: fakeProfile });
    });

    it('upsert: deve repassar patientId, payload validado e actorId, definir Cache-Control: no-store e retornar 200 com { clinicalProfile }', async () => {
        const payload = {
            bloodType: 'A+',
            hasKnownAllergies: false,
            allergies: [],
        };
        mockReq.body = payload;

        const savedProfile = {
            id: 'profile-1',
            patientId: 'patient-123',
            exists: true,
            bloodType: 'A+',
            hasKnownAllergies: false,
            allergies: [],
        };
        mockClinicalProfileService.upsert.mockResolvedValue(savedProfile);

        await controller.upsert(mockReq as Request, mockRes as Response);

        expect(mockClinicalProfileService.upsert).toHaveBeenCalledWith('patient-123', payload, 'actor-456');
        expect(mockRes.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith({ clinicalProfile: savedProfile });
    });
});
