// Lista de chaves que nunca devem ir pra um log ou pro Sentry, mesmo em caso de erro.
// Inclui credenciais/tokens e dados pessoais identificáveis/sensíveis (PII - LGPD Art. 5º, II).
// A comparação é case-insensitive (todas as chaves aqui estão em minúsculas).
const SENSITIVE_KEYS = new Set([
    // Credenciais e tokens
    'password',
    'passwordconfirmation',
    'newpassword',
    'currentpassword',
    'oldpassword',
    'token',
    'refreshtoken',
    'resetpasswordtoken',
    'totpsecret',
    'code',
    'recoverycode',
    'backupcode',
    'backupcodes',
    'challengetoken',
    'manualentrykey',
    'otpauthurl',
    // Dados pessoais e sensíveis (PII - LGPD)
    'email',
    'firstname',
    'lastname',
    'fullname',
    'socialname',
    'cpf',
    'cnpj',
    'rg',
    'phone',
    'cellphone',
    'telephone',
    'birthdate',
    'biologicalsex',
    'genderidentity',
    'genderidentityother',
    'isincapable',
    'address',
    'street',
    'streetnumber',
    'neighborhood',
    'city',
    'state',
    'zipcode',
    'cep',
    'emergencycontactname',
    'emergencycontactphone',
    'insurancecardnumber',
    'administrativenotes',
    'spousename',
    'spousecpf',
    'spousebirthdate',
    'spousephone',
    'legalguardianname',
    'legalguardiancpf',
    'legalguardianbirthdate',
    'legalguardianphone',
    'bloodtype',
    'hasknownallergies',
    'allergies',
    'clinicalalerts',
    'chronicconditions',
    'continuousmedications',
    'pastsurgeries',
    'familyhistory',
    'smokingstatus',
    'alcoholuse',
    'physicalactivity',
    'generalclinicalnotes',
]);

export function sanitizeBody(body: unknown): unknown {
    if (!body || typeof body !== 'object') return body;
    if (Array.isArray(body)) return body.map(sanitizeBody);

    return Object.fromEntries(
        Object.entries(body as Record<string, unknown>).map(([key, value]) => {
            if (SENSITIVE_KEYS.has(key.toLowerCase())) return [key, '[REDACTED]'];
            return [key, typeof value === 'object' ? sanitizeBody(value) : value];
        }),
    );
}
