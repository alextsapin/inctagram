export type Me = {
    userId: string;
    username: string;
    email: string | null;
    accountType: 'personal' | 'business';
    businessUntil: string | null;
};
