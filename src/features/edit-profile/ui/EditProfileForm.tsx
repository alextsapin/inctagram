/* eslint-disable no-console */

'use client';

/* eslint-disable jsx-a11y/label-has-associated-control */

import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { normalizeProfileError, type OwnProfile } from '@/entities/profile';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Combobox } from '@/shared/ui/combobox';
import { DatePicker } from '@/shared/ui/date-picker';
import { Input } from '@/shared/ui/input';
import { useSuccessAlert } from '@/shared/ui/success-alert';
import { Textarea } from '@/shared/ui/textarea';

import { isValidDraft } from '../model/isValidDraft';
import {
    COUNTRY_OPTIONS,
    getCityOptions,
    getCountryCode,
    withSavedValue,
} from '../model/options';
import {
    toFormField,
    toFormValues,
    toUpdateProfileDto,
} from '../model/profileFormValues';
import {
    aboutMeRules,
    getDateOfBirthRules,
    firstNameRules,
    lastNameRules,
    usernameRules,
} from '../model/rules';
import type { EditProfileValues } from '../model/types';
import { useUpdateProfile } from '../model/useUpdateProfile';

import css from './edit-profile-form.module.scss';

const PROFILE_DRAFT_KEY = 'profile-settings-draft';
// Текст из ТЗ. «Success!» перед ним Alert дописывает сам
const SAVED_MESSAGE = 'Your settings are saved!';

type EditProfileFormProps = {
    // Свой профиль из GET /api/v1/profile: им заполняются поля
    profile: OwnProfile;
    photo?: React.ReactNode;
};

export const EditProfileForm = ({
    profile,
    photo,
}: EditProfileFormProps): React.JSX.Element => {
    const {
        register,
        control,
        handleSubmit,
        setValue,
        reset,
        trigger,
        getValues,
        getFieldState,
        setError,
        formState: { errors, isValid },
    } = useForm<EditProfileValues>({
        mode: 'onTouched',
        // Форма появляется на экране, когда профиль уже загружен (это делает
        // EditProfile). Когда профиль обновится, поля обновит эффект ниже
        defaultValues: toFormValues(profile),
    });
    const { mutate: updateProfile, isPending } = useUpdateProfile();
    const showSuccess = useSuccessAlert();
    // Ошибка, которую не к чему привязать под полем: сервер недоступен и т. п.
    const [serverError, setServerError] = useState<string | null>(null);

    const searchParams = useSearchParams();
    const [shouldValidate, setShouldValidate] = useState(false);

    // Профиль обновился: сохранили или перезапросили при возврате на вкладку.
    // Нетронутые поля берут свежие данные, а то, что пользователь уже начал
    // менять, остаётся (keepDirtyValues). Иначе форма показывала бы старые
    // значения и отправила бы их, хотя пользователь их не трогал.
    // keepErrors и keepTouched: без них reset стёр бы показанные ошибки,
    // например «младше 13 лет», и кнопка была бы неактивна без объяснения.
    // Этот эффект стоит до восстановления черновика: при первом показе формы
    // сначала профиль, потом черновик поверх него
    useEffect(() => {
        // Сохраняем пару целиком: сброшенный город может совпадать с исходным.
        const keepLocation =
            getFieldState('country').isDirty || getFieldState('city').isDirty;
        const [countryValue, cityValue] = getValues(['country', 'city']);

        reset(toFormValues(profile), {
            keepDirtyValues: true,
            keepErrors: true,
            keepTouched: true,
        });

        if (keepLocation) {
            setValue('country', countryValue, { shouldDirty: true });
            setValue('city', cityValue, { shouldDirty: true });
        }
    }, [profile, reset, getFieldState, getValues, setValue]);

    useEffect(() => {
        const shouldRestore = searchParams?.get('restore') === '1';

        // 1. Если вернулись не через Privacy Policy — удаляем черновик
        if (!shouldRestore) {
            removeDraft();

            return;
        }

        try {
            const draft = sessionStorage.getItem(PROFILE_DRAFT_KEY);

            if (draft) {
                const parsedDraft: unknown = JSON.parse(draft);

                if (isValidDraft(parsedDraft)) {
                    // keepDefaultValues: исходными остаются данные профиля, а поля
                    // черновика считаются изменёнными. Тогда обновление профиля
                    // (эффект выше) их не затрёт
                    reset(
                        {
                            ...parsedDraft,
                            dateOfBirth: parsedDraft.dateOfBirth
                                ? new Date(parsedDraft.dateOfBirth)
                                : null,
                        },
                        { keepDefaultValues: true },
                    );

                    setShouldValidate(true);
                }
            }
        } catch (error) {
            console.error('Ошибка восстановления черновика:', error);
        } finally {
            removeDraft();
            window.history.replaceState(null, '', '/profile/settings');
        }
    }, [searchParams, reset]);

    useEffect(() => {
        if (!shouldValidate) return;
        // Сбрасываем флаг, чтобы валидация не запускалась повторно
        setShouldValidate(false);

        trigger();
    }, [shouldValidate, trigger]);

    const saveDraft = (): void => {
        try {
            const values = getValues();

            sessionStorage.setItem(
                PROFILE_DRAFT_KEY,
                JSON.stringify({
                    ...values,
                    dateOfBirth: values.dateOfBirth
                        ? values.dateOfBirth.toISOString()
                        : null,
                }),
            );
        } catch (error) {
            console.error('Ошибка сохранения черновика:', error);
        }
    };

    const removeDraft = (): void => {
        try {
            sessionStorage.removeItem(PROFILE_DRAFT_KEY);
        } catch (error) {
            console.error('Ошибка удаления черновика:', error);
        }
    };

    // Список городов зависит от выбранной страны.
    // useWatch, а не watch: watch не дружит с React Compiler, который включён в проекте
    const country = useWatch({ control, name: 'country' });

    const iso = getCountryCode(country);
    const cities = useQuery({
        queryKey: ['profile-cities', iso],
        queryFn: () => (iso ? getCityOptions(iso) : []),
        enabled: !!iso,
        staleTime: Infinity,
        retry: false,
    });
    const cityOptions = cities.data ?? [];
    const loading = !!iso && cities.isPending;

    const onSubmit = (values: EditProfileValues): void => {
        setServerError(null);

        const dto = toUpdateProfileDto(values, profile);

        // Ничего не изменилось: запрос не нужен, данные на сервере уже такие
        if (Object.keys(dto).length === 0) {
            showSuccess(SAVED_MESSAGE);

            return;
        }

        updateProfile(dto, {
            onSuccess: () => showSuccess(SAVED_MESSAGE),
            onError: error => {
                normalizeProfileError(error).forEach(({ field, message }) => {
                    const formField = field ? toFormField(field) : undefined;

                    // Ошибку поля (409 — username занят, 400 — неверное значение)
                    // показываем под этим полем, остальные — в Alert
                    if (formField) {
                        setError(formField, { message });
                    } else {
                        setServerError(message);
                    }
                });
            },
        });
    };

    return (
        <form className={css.form} onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className={css.columns}>
                {photo}

                <div className={css.fields}>
                    <div className={css.field}>
                        <label htmlFor="username" className={css.label}>
                            Username<span className={css.required}>*</span>
                        </label>
                        <Input
                            id="username"
                            error={!!errors.username}
                            aria-describedby={
                                errors.username ? 'username-error' : undefined
                            }
                            {...register('username', usernameRules)}
                        />
                        {errors.username && (
                            <span id="username-error" className={css.error}>
                                {errors.username.message}
                            </span>
                        )}
                    </div>

                    <div className={css.field}>
                        <label htmlFor="firstName" className={css.label}>
                            First Name<span className={css.required}>*</span>
                        </label>
                        <Input
                            id="firstName"
                            error={!!errors.firstName}
                            aria-describedby={
                                errors.firstName ? 'firstName-error' : undefined
                            }
                            {...register('firstName', firstNameRules)}
                        />
                        {errors.firstName && (
                            <span id="firstName-error" className={css.error}>
                                {errors.firstName.message}
                            </span>
                        )}
                    </div>

                    <div className={css.field}>
                        <label htmlFor="lastName" className={css.label}>
                            Last Name<span className={css.required}>*</span>
                        </label>
                        <Input
                            id="lastName"
                            error={!!errors.lastName}
                            aria-describedby={
                                errors.lastName ? 'lastName-error' : undefined
                            }
                            {...register('lastName', lastNameRules)}
                        />
                        {errors.lastName && (
                            <span id="lastName-error" className={css.error}>
                                {errors.lastName.message}
                            </span>
                        )}
                    </div>

                    <div className={css.field}>
                        <label htmlFor="dateOfBirth" className={css.label}>
                            Date of birth
                        </label>
                        {/* DatePicker и Select — не обычные input, поэтому подключаем через Controller */}
                        <Controller
                            name="dateOfBirth"
                            control={control}
                            rules={getDateOfBirthRules(profile.dateOfBirth !== null)}
                            render={({ field }) => (
                                <DatePicker
                                    id="dateOfBirth"
                                    value={field.value ?? undefined}
                                    onChange={date => {
                                        // Пустую дату храним как null (см. EditProfileValues)
                                        field.onChange(date ?? null);
                                        // У календаря нет blur. Вызываем onBlur сами,
                                        // чтобы форма сразу проверила дату (режим onTouched)
                                        field.onBlur();
                                    }}
                                    error={!!errors.dateOfBirth}
                                    fullWidth
                                />
                            )}
                        />
                        {errors.dateOfBirth && (
                            <span className={css.error}>
                                {errors.dateOfBirth.message}{' '}
                                {/* Ссылка нужна только к ошибке возраста (type validate),
                                    а не к пустому полю (type required) */}
                                {errors.dateOfBirth.type === 'validate' && (
                                    <Link
                                        href="/privacy-policy?from=settings"
                                        className={css['error-link']}
                                        onClick={saveDraft}
                                    >
                                        Privacy Policy
                                    </Link>
                                )}
                            </span>
                        )}
                    </div>

                    <div className={css.row}>
                        <div className={css.field}>
                            <label htmlFor="country" className={css.label}>
                                Select your country
                            </label>
                            <Controller
                                name="country"
                                control={control}
                                render={({ field }) => (
                                    <Combobox
                                        {...field}
                                        id="country"
                                        options={withSavedValue(
                                            COUNTRY_OPTIONS,
                                            field.value,
                                        )}
                                        placeholder="Country"
                                        onChange={value => {
                                            if (value === field.value) return;

                                            field.onChange(value);
                                            // Новая страна — старый город ей не подходит, сбрасываем
                                            setValue('city', '', { shouldDirty: true });
                                        }}
                                    />
                                )}
                            />
                        </div>

                        <div className={css.field}>
                            <label htmlFor="city" className={css.label}>
                                Select your city
                            </label>
                            <Controller
                                name="city"
                                control={control}
                                render={({ field }) => (
                                    <Combobox
                                        key={country}
                                        {...field}
                                        id="city"
                                        options={withSavedValue(
                                            cityOptions,
                                            field.value,
                                            iso,
                                        )}
                                        placeholder="City"
                                        disabled={!cityOptions.length}
                                    />
                                )}
                            />
                            {loading && (
                                <span role="status" className={css.label}>
                                    Loading cities...
                                </span>
                            )}
                            {country &&
                                !loading &&
                                !cities.isError &&
                                !cityOptions.length && (
                                    <span role="status" className={css.label}>
                                        No cities available.
                                    </span>
                                )}
                            {cities.isError && (
                                <div>
                                    <span className={css.error} role="alert">
                                        Could not load cities.
                                    </span>
                                    <Button
                                        variant="text"
                                        onClick={() => cities.refetch()}
                                    >
                                        Retry
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className={css.field}>
                        <label htmlFor="aboutMe" className={css.label}>
                            About Me
                        </label>
                        <Textarea
                            id="aboutMe"
                            error={!!errors.aboutMe}
                            aria-describedby={
                                errors.aboutMe ? 'aboutMe-error' : undefined
                            }
                            {...register('aboutMe', aboutMeRules)}
                        />
                        {errors.aboutMe && (
                            <span id="aboutMe-error" className={css.error}>
                                {errors.aboutMe.message}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className={css.footer}>
                {/* Кнопка неактивна, пока в форме есть ошибки или пустые обязательные
                    поля, и пока идёт сохранение */}
                <Button type="submit" disabled={!isValid || isPending}>
                    Save Changes
                </Button>
            </div>

            {serverError && (
                <Alert
                    open
                    onClose={() => setServerError(null)}
                    type="error"
                    message={serverError}
                />
            )}
        </form>
    );
};
