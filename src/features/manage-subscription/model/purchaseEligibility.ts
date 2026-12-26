import type { Me } from '@/entities/session';
import type { CurrentSubscription } from '@/entities/subscription';

/** Equal instants across ISO-8601 variants; two invalid dates never match. */
export function sameBusinessUntil(
    left: string | null | undefined,
    right: string | null | undefined,
): boolean {
    if (left === null && right === null) return true;
    if (typeof left !== 'string' || typeof right !== 'string') return false;
    const a = Date.parse(left);
    const b = Date.parse(right);

    return Number.isFinite(a) && Number.isFinite(b) && a === b;
}

export function purchaseAllowed(user?: Me, state?: CurrentSubscription): boolean {
    if (user?.accountType !== 'personal' || !state || state.autoRenew) return false;
    const { businessUntil } = state;

    if (businessUntil === null) return user.businessUntil === null;

    return (
        sameBusinessUntil(businessUntil, user.businessUntil) &&
        Date.parse(businessUntil) <= Date.now()
    );
}
