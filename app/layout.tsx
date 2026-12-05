import type { Metadata } from 'next';

import { QueryProvider, StoreProvider } from '@/app/providers';
import { SuccessAlert } from '@/shared/ui/success-alert';
import { Header } from '@/widgets/header';

import { inter } from './fonts/inter';
import './globals.scss';

const DEFAULT_LOCAL_PORT = 3000;

export const metadata: Metadata = {
    metadataBase: new URL(
        process.env.SITE_URL ||
            `http://localhost:${process.env.PORT || DEFAULT_LOCAL_PORT}`,
    ),
    title: 'Inctagram',
    description: 'Inctagram — a social network by Black Dragons.',
};

const RootLayout = ({
    children,
    modal,
}: {
    children: React.ReactNode;
    modal: React.ReactNode;
}): React.JSX.Element => {
    return (
        <html lang="en" className={inter.variable}>
            <body>
                <StoreProvider>
                    <QueryProvider>
                        <Header />
                        {children}
                        {modal}
                        <SuccessAlert />
                    </QueryProvider>
                </StoreProvider>
            </body>
        </html>
    );
};

export default RootLayout;
