// Значения формы General Information
export type EditProfileValues = {
    username: string;
    firstName: string;
    lastName: string;
    // null — дата не выбрана. Именно null, а не undefined: на undefined
    // react-hook-form подставляет начальное значение, и стёртая дата вернулась бы
    dateOfBirth: Date | null;
    country: string;
    city: string;
    aboutMe: string;
};
