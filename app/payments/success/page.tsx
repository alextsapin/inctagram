import { redirect } from 'next/navigation';

import { navigationItems } from '@/shared/config/navigation';

const PaymentSuccessPage = (): never => {
    redirect(navigationItems.profile.href);
};

export default PaymentSuccessPage;
