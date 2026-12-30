import type { SelectOption } from '@/shared/ui/select';

export const filterOptions = (
    options: readonly SelectOption[],
    query: string,
): readonly SelectOption[] => {
    const term = query.trim().toLowerCase();

    if (!term) return options;

    const prefix: SelectOption[] = [];
    const other: SelectOption[] = [];

    options.forEach(option => {
        const index = option.label.toLowerCase().indexOf(term);

        if (index === 0) prefix.push(option);
        else if (index > 0) other.push(option);
    });

    return prefix.concat(other);
};
