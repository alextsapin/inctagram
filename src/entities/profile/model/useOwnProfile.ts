'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { profileApi } from '../api/profileApi';
import { profileQueryKeys } from '../api/queryKeys';

import type { OwnProfile } from './types';

// Свой профиль для формы настроек (GET /api/v1/profile, нужен вход).
// Вызывать только там, где пользователь уже вошёл: на странице настроек
// гостя перенаправляет ProfileSettings
export const useOwnProfile = (): UseQueryResult<OwnProfile, Error> =>
    useQuery({
        queryKey: profileQueryKeys.own(),
        queryFn: () => profileApi.getOwnProfile(),
    });
