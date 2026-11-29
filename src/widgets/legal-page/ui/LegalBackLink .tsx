'use client';

import { Suspense } from 'react';

import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import arrowBack from '../assets/arrow-back.svg';

import css from './legal-page.module.scss';

const ICON_SIZE = 24;

export const LegalBackLink = (): React.JSX.Element => {
    const searchParams = useSearchParams();
    const from = searchParams?.get('from');

    const href = from === 'settings' ? '/profile/settings?restore=1' : '/sign-up';
    const text = from === 'settings' ? 'Back to Settings' : 'Back to Sign Up';

    return (
        <Suspense fallback={null}>
            <Link href={href} className={css.back}>
                <Image src={arrowBack} alt="" width={ICON_SIZE} height={ICON_SIZE} />
                {text}
            </Link>
        </Suspense>
    );
};
