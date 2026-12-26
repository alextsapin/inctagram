// NumberFormat принимает даже неизвестные трёхбуквенные коды.
const supportedCurrencies = Intl.supportedValuesOf?.('currency');
const decimalFormat = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 21 });

export const formatCurrency = (amount: number, currency: string): string => {
    if (!Number.isFinite(amount)) return '—';

    const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';

    if (!code || (supportedCurrencies && !supportedCurrencies.includes(code))) {
        return decimalFormat.format(amount);
    }

    try {
        return new Intl.NumberFormat(undefined, {
            style: 'currency',
            currency: code,
        }).format(amount);
    } catch {
        return decimalFormat.format(amount);
    }
};

const MINOR_UNITS = 100;

export const formatBillingAmount = (amount: number, currency: 'RUB' | 'USD'): string =>
    Number.isFinite(amount) ? formatCurrency(amount / MINOR_UNITS, currency) : '—';

/** History amounts: divide by 100 only for confirmed billing currencies. */
export const formatPurchaseAmount = (amount: number | null, currency: string): string => {
    if (amount === null || !Number.isFinite(amount)) return '—';
    if (currency === 'USD' || currency === 'RUB')
        return formatBillingAmount(amount, currency);
    if (!currency.trim()) return '—';

    return formatCurrency(amount, currency);
};
