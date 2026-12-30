import { redirect } from 'next/navigation';

import { paymentCancelReturnHref } from '@/shared/config/navigation';

const PaymentCancelPage = (): never => {
    redirect(paymentCancelReturnHref);
};

export default PaymentCancelPage;
