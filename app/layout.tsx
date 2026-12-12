import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';

import { QueryProvider, StoreProvider } from '@/app/providers';
import { PaymentProvider } from '@/features/manage-subscription';
import { SuccessAlert } from '@/shared/ui/success-alert';
import { AppLayout } from '@/widgets/app-layout';

import './globals.scss';

const DEFAULT_LOCAL_PORT = 3000;

const inter = Inter({
    subsets: ['latin', 'cyrillic'],
    variable: '--font-inter',
    display: 'swap',
    preload: false,
});

export const metadata: Metadata = {
    metadataBase: new URL(
        process.env.SITE_URL ||
            `http://localhost:${process.env.PORT || DEFAULT_LOCAL_PORT}`,
    ),
    title: 'Inctagram',
    description: 'Inctagram — a social network by Black Dragons.',
};

export const viewport: Viewport = { viewportFit: 'cover' };

const RootLayout = ({
    children,
    modal,
}: {
    children: React.ReactNode;
    modal: React.ReactNode;
}): React.JSX.Element => {
    return (
        <html lang="en" className={inter.variable}>
            <body className={inter.className}>
                <StoreProvider>
                    <QueryProvider>
                        <PaymentProvider>
                            <AppLayout>{children}</AppLayout>
                        </PaymentProvider>
                        {modal}
                        <SuccessAlert />
                    </QueryProvider>
                </StoreProvider>
            </body>
        </html>
    );
};

export default RootLayout;
