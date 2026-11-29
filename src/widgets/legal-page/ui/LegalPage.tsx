import { Suspense } from 'react';

import css from './legal-page.module.scss';
import { LegalBackLink } from './LegalBackLink';

type LegalPageProps = {
    title: string;
    // Каждая строка массива — отдельный абзац
    paragraphs: string[];
};

// Общая разметка для страниц Terms of Service и Privacy Policy:
// ссылка назад, заголовок и текст по центру
export const LegalPage = ({ title, paragraphs }: LegalPageProps): React.JSX.Element => {
    return (
        <main className="container">
            {/* Пока сюда попадают только с регистрации, поэтому ссылка на /sign-up */}
            <Suspense fallback={null}>
                <LegalBackLink />
            </Suspense>
            <h1 className={css.title}>{title}</h1>

            <div className={css.text}>
                {paragraphs.map(paragraph => (
                    <p key={paragraph}>{paragraph}</p>
                ))}
            </div>
        </main>
    );
};
