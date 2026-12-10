import { Skeleton } from '@/shared/ui/skeleton';

import css from './edit-profile-form.module.scss';

const LABEL_HEIGHT = 24;
const FIELD_HEIGHT = 36;
const BIO_HEIGHT = 84;
const LABEL_WIDTH = 110;
const SAVE_WIDTH = 141;

const Field = ({ height = FIELD_HEIGHT }: { height?: number }): React.JSX.Element => (
    <div className={css.field}>
        <Skeleton width={LABEL_WIDTH} height={LABEL_HEIGHT} />
        <Skeleton height={height} />
    </div>
);

export const EditProfileFormSkeleton = (): React.JSX.Element => (
    <div className={css.form} role="status" aria-label="Loading profile settings">
        <div className={css.columns}>
            <div className={css['preview-photo']}>
                <div className={css['preview-avatar']}>
                    <Skeleton height="100%" borderRadius="50%" />
                </div>
                <Skeleton height={FIELD_HEIGHT} />
            </div>
            <div className={css.fields}>
                <Field />
                <Field />
                <Field />
                <Field />
                <div className={css.row}>
                    <Field />
                    <Field />
                </div>
                <Field height={BIO_HEIGHT} />
            </div>
        </div>
        <div className={css.footer}>
            <Skeleton width={SAVE_WIDTH} height={FIELD_HEIGHT} />
        </div>
    </div>
);
