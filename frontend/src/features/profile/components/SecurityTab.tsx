import { ActiveSessionsCard } from './ActiveSessionsCard';
import { ChangePasswordCard } from './ChangePasswordCard';
import { TrustedDevicesCard } from './TrustedDevicesCard';
import { TwoFactorSecurityCard } from './two-factor/TwoFactorSecurityCard';

interface SecurityTabProps {
    isActive: boolean;
    twoFactorEnabled: boolean;
}

export function SecurityTab({ isActive, twoFactorEnabled }: SecurityTabProps) {
    return (
        <div role="tabpanel" aria-label="Segurança e 2FA" className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <ChangePasswordCard />
                <TwoFactorSecurityCard isTabActive={isActive} initialEnabled={twoFactorEnabled} />
            </div>

            <ActiveSessionsCard enabled={isActive} />

            {twoFactorEnabled && <TrustedDevicesCard enabled={isActive} />}
        </div>
    );
}
