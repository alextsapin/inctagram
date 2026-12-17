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
