import 'dotenv/config';

import { logger } from '@/common/utils/logger';
import { closeDatabaseConnection, databaseInstance, testDatabaseConnection } from '@/database';
import { ZodError } from 'zod';
import { runMockSeed } from './seed-mock.service';
import { seedWhatsappDefaults } from './seed-whatsapp.service';
import { DrizzleSeedStore, runSeed } from './seed.service';

function flushLogger(): Promise<void> {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, 500);
        timer.unref();
        logger.flush(() => {
            clearTimeout(timer);
            resolve();
        });
    });
}

async function main() {
    let exitCode = 0;

    try {
        const isMockMode = process.argv.includes('--mock') || process.env.SEED_MOCK?.trim().toLowerCase() === 'true';
        if (isMockMode && process.env.NODE_ENV === 'production') {
            throw new Error('[Seed] Seed mock é proibido em ambiente de produção.');
        }

        await testDatabaseConnection();

        const store = new DrizzleSeedStore(databaseInstance);
        const result = await runSeed(process.env, { store });

        logger.info(
            {
                permissionsTotal: result.permissionsTotal,
                permissionsInserted: result.permissionsInserted,
                departmentsTotal: result.departmentsTotal,
                departmentsInserted: result.departmentsInserted,
                permissionTemplatesTotal: result.permissionTemplatesTotal,
                permissionTemplatesInserted: result.permissionTemplatesInserted,
                paymentMethodsTotal: result.paymentMethodsTotal,
                paymentMethodsInserted: result.paymentMethodsInserted,
                expenseCategoriesTotal: result.expenseCategoriesTotal,
                expenseCategoriesInserted: result.expenseCategoriesInserted,
                superAdminStatus: result.superAdmin.status,
                superAdminId: result.superAdmin.userId,
            },
            '[Seed] Seed concluído com sucesso.',
        );

        if (result.superAdmin.status === 'conflict_existing_non_super_admin') {
            logger.warn(
                { userId: result.superAdmin.userId },
                '[Seed] Já existe um usuário comum com SEED_SUPER_ADMIN_EMAIL. Nenhuma promoção automática nem alteração de senha foi realizada por segurança.',
            );
        } else if (result.superAdmin.status === 'skipped_no_credentials') {
            logger.info('[Seed] SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD não informados — criação do Super Admin ignorada.');
        }

        const createdById = result.superAdmin.status === 'created' || result.superAdmin.status === 'already_exists' ? (result.superAdmin.userId ?? null) : null;
        const whatsappSeed = await seedWhatsappDefaults(databaseInstance, createdById);
        logger.info({ ...whatsappSeed }, '[Seed] Infraestrutura do WhatsApp verificada.');

        if (isMockMode) {
            const mockResult = await runMockSeed(databaseInstance, { createdById });
            logger.info(
                {
                    usersTotal: mockResult.usersTotal,
                    usersInserted: mockResult.usersInserted,
                    departmentLinksInserted: mockResult.departmentLinksInserted,
                    patientsTotal: mockResult.patientsTotal,
                    patientsInserted: mockResult.patientsInserted,
                    ...(process.env.NODE_ENV === 'development' ? { defaultPassword: mockResult.defaultPassword } : {}),
                },
                '[Seed] Seed mock concluído com sucesso.',
            );
        }
    } catch (error) {
        exitCode = 1;

        if (error instanceof ZodError) {
            logger.error({ issues: error.issues }, '[Seed] Variáveis de ambiente de seed inválidas.');
        } else {
            logger.error({ err: error }, '[Seed] Falha ao executar seed do banco de dados.');
        }
    } finally {
        try {
            await closeDatabaseConnection();
        } catch (closeError) {
            logger.error({ err: closeError }, '[Seed] Erro ao encerrar pool do PostgreSQL.');
        }

        await flushLogger();
        process.exit(exitCode);
    }
}

void main();
