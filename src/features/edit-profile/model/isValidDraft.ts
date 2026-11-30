import type { EditProfileValues } from './types';

type StoredProfileDraft = Omit<EditProfileValues, 'dateOfBirth'> & {
    dateOfBirth: string | null;
};

const isValidDate = (value: string): boolean => {
    const date = new Date(value);

    return !Number.isNaN(date.getTime()) && date.toISOString() === value;
};

export const isValidDraft = (value: unknown): value is StoredProfileDraft => {
    if (!value || typeof value !== 'object') return false;

    const draft = value as Record<string, unknown>;

    return (
        typeof draft.username === 'string' &&
        typeof draft.firstName === 'string' &&
        typeof draft.lastName === 'string' &&
        (draft.dateOfBirth === null ||
            (typeof draft.dateOfBirth === 'string' && isValidDate(draft.dateOfBirth))) &&
        typeof draft.country === 'string' &&
        typeof draft.city === 'string' &&
        typeof draft.aboutMe === 'string'
    );
};
