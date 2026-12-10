'use client';

import Image from 'next/image';
import Link from 'next/link';

import { useSession } from '@/entities/session';

import illustration from '../assets/not-found.svg';

import css from './not-found.module.scss';

// Страница 404: Next показывает её на любом несуществующем адресе.
// Вошедший пользователь видит сайдбар и уходит по нему на другие страницы,
// гостю сайдбар не показываем, поэтому даём кнопку на главную
export const NotFound = (): React.JSX.Element => {
    const { user } = useSession();

    return (
        <div className={css.root}>
            <h1 className={css.title}>Page not found</h1>
            <p>The page you are looking for doesn&apos;t exist</p>

            {/* alt пустой: картинка для красоты, смысл передаёт текст выше */}
            <Image
                src={illustration}
                alt=""
                style={{ maxWidth: '100%', height: 'auto' }}
            />

            {!user && (
                <Link href="/" className={css.link}>
                    Back to Main
                </Link>
            )}
        </div>
    );
};
