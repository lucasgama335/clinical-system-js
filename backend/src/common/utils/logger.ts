import { env } from '@/env';
import pino, { LoggerOptions, TransportTargetOptions } from 'pino';

const isProduction = env.NODE_ENV === 'production';
const shouldLogToFile = env.LOG_TO_FILE === 'true';

const baseOptions: LoggerOptions = {
    level: env.LOG_LEVEL,
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
            'body.password',
            'body.passwordConfirmation',
            'body.oldPassword',
            'body.newPassword',
            'body.resetPasswordToken',
            'body.token',
            'body.email',
            'body.firstName',
            'body.lastName',
            'body.fullName',
            'body.socialName',
            'body.patientName',
            'body.cpf',
            'body.birthDate',
            'body.biologicalSex',
            'body.genderIdentity',
            'body.genderIdentityOther',
            'body.isIncapable',
            'body.phone',
            'body.emergencyContactName',
            'body.emergencyContactPhone',
            'body.zipCode',
            'body.street',
            'body.streetNumber',
            'body.neighborhood',
            'body.city',
            'body.state',
            'body.insuranceCardNumber',
            'body.administrativeNotes',
            'body.notes',
            'body.spouseName',
            'body.spouseCpf',
            'body.spouseBirthDate',
            'body.spousePhone',
            'body.legalGuardianName',
            'body.legalGuardianCpf',
            'body.legalGuardianBirthDate',
            'body.legalGuardianPhone',
            'body.code',
            'body.recoveryCode',
            'body.challengeToken',
            'body.bloodType',
            'body.hasKnownAllergies',
            'body.allergies',
            'body.clinicalAlerts',
            'body.chronicConditions',
            'body.continuousMedications',
            'body.pastSurgeries',
            'body.familyHistory',
            'body.smokingStatus',
            'body.alcoholUse',
            'body.physicalActivity',
            'body.generalClinicalNotes',
            'body.chiefComplaint',
            'body.subjective',
            'body.objective',
            'body.assessment',
            'body.plan',
            'body.diagnoses',
            'body.vitalSigns',
            'body.originalFilename',
            'body.storageKey',
            'body.uploadUrl',
        ],
        censor: '[REDACTED]',
    },
};

function createLogger() {
    if (isProduction && !shouldLogToFile) {
        return pino(baseOptions);
    }
    const targets: TransportTargetOptions[] = [
        isProduction ? { target: 'pino/file', options: { destination: 1 }, level: env.LOG_LEVEL } : { target: 'pino-pretty', options: { colorize: true }, level: env.LOG_LEVEL },
    ];
    if (shouldLogToFile) {
        targets.push({
            target: 'pino-roll',
            options: {
                file: './logs/error',
                dateFormat: 'yyyy-MM-dd',
                extension: '.log',
                frequency: 'daily',
                size: '10m',
                mkdir: true,
                limit: {
                    count: 30,
                    removeOtherLogFiles: true,
                },
            },
            level: 'error',
        });
    }
    return pino({
        ...baseOptions,
        transport: {
            targets,
        },
    });
}

export const logger = createLogger();
