import type { Me } from '@/entities/session';
import type { CurrentSubscription } from '@/entities/subscription';

export function purchaseAllowed(user?: Me, state?: CurrentSubscription): boolean {
    if (user?.accountType !== 'personal' || !state || state.autoRenew) return false;
    const { businessUntil } = state;

    if (businessUntil === null) return user.businessUntil === null;
    const end = Date.parse(businessUntil);

    return (
        user.businessUntil !== null &&
        end === Date.parse(user.businessUntil) &&
        end <= Date.now()
    );
}
