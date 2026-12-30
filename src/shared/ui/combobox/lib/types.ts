import type { SelectOption } from '@/shared/ui/select';

export type ComboboxProps = {
    options: readonly SelectOption[];
    value: string;
    onChange: (value: string) => void;
    onBlur?: () => void;
    ref?: React.Ref<HTMLInputElement>;
    placeholder?: string;
    disabled?: boolean;
    id?: string;
    name?: string;
    className?: string;
    error?: boolean;
    noResultsText?: string;
    clearLabel?: string;
    toggleLabel?: string;
    'aria-label'?: string;
    'aria-describedby'?: string;
};
