export const formatCurrency = (amount: number, currency: string): string => {
    return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
    }).format(amount);
};
