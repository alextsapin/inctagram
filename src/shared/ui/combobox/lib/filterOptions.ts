import type { SelectOption } from '@/shared/ui/select';

export const wordPrefixPattern = (query: string): RegExp | null => {
    const term = query.trim();

    if (!term) return null;

    const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');

    // Letters, combining marks and numbers continue the current word.
    return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${literal}`, 'iu');
};

export const filterOptions = (
    options: readonly SelectOption[],
    query: string,
): readonly SelectOption[] => {
    const pattern = wordPrefixPattern(query);

    if (!pattern) return options;

    const exact: SelectOption[] = [];
    const prefix: SelectOption[] = [];
    const other: SelectOption[] = [];

    options.forEach(option => {
        const match = pattern.exec(option.label);

        if (!match) return;
        if (match.index > 0) other.push(option);
        else if (match[0].length === option.label.length) exact.push(option);
        else prefix.push(option);
    });

    return exact.concat(prefix, other);
};
