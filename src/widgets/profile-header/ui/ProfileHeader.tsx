import type { ReactNode } from 'react';

import Image from 'next/image';

import css from './profile-header.module.scss';

const AVATAR_SIZE = 204;

// Иконка подтверждения аккаунта (двойная галочка) из макета Pixso.
const VerifiedBadge = (): React.JSX.Element => (
    <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        aria-label="Verified account"
        className={css.badge}
    >
        <path
            d="M11.08 4.14001C11.011 4.08537 10.9318 4.04494 10.8471 4.02105C10.7624 3.99716 10.6738 3.99029 10.5864 4.00083C10.499 4.01136 10.4145 4.0391 10.3379 4.08244C10.2613 4.12578 10.194 4.18387 10.14 4.25334L5.47332 10.2533L3.18665 7.46668C3.13302 7.39528 3.06558 7.33539 2.98835 7.29055C2.91112 7.24572 2.82567 7.21685 2.73708 7.20568C2.64848 7.1945 2.55854 7.20123 2.47259 7.22549C2.38665 7.24974 2.30645 7.29101 2.23677 7.34685C2.16708 7.40269 2.10932 7.47196 2.06692 7.55055C2.02451 7.62914 1.99833 7.71545 1.98993 7.80435C1.98152 7.89326 1.99107 7.98294 2.01799 8.06809C2.04491 8.15323 2.08866 8.2321 2.14665 8.30001L4.92665 11.7533C4.9894 11.8307 5.06868 11.893 5.15866 11.9357C5.24865 11.9784 5.34706 12.0003 5.44665 12C5.55237 12.0047 5.65769 11.9842 5.75391 11.9402C5.85013 11.8961 5.93448 11.8298 5.99999 11.7467L11.22 5.08001C11.2732 5.00936 11.3118 4.92883 11.3336 4.8431C11.3554 4.75738 11.3599 4.66817 11.3469 4.58069C11.3339 4.4932 11.3035 4.40918 11.2577 4.33352C11.2119 4.25787 11.1515 4.19209 11.08 4.14001Z"
            fill="currentColor"
        />
        <path
            d="M14.4133 4.14001C14.3443 4.08537 14.2652 4.04494 14.1804 4.02105C14.0957 3.99716 14.0071 3.99029 13.9197 4.00083C13.8323 4.01136 13.7479 4.0391 13.6713 4.08244C13.5947 4.12578 13.5274 4.18387 13.4733 4.25334L8.80666 10.2533L8.4 9.75334L7.56 10.8333L8.29333 11.7467C8.35608 11.824 8.43536 11.8863 8.52534 11.929C8.61533 11.9717 8.71373 11.9937 8.81333 11.9933C8.91347 11.9929 9.01221 11.9699 9.10224 11.926C9.19226 11.8822 9.27125 11.8186 9.33333 11.74L14.5533 5.07334C14.6055 5.0029 14.6433 4.92286 14.6645 4.8378C14.6857 4.75274 14.6899 4.66433 14.6769 4.57764C14.6639 4.49095 14.6339 4.40767 14.5887 4.33258C14.5435 4.25748 14.4839 4.19204 14.4133 4.14001Z"
            fill="currentColor"
        />
        <path
            d="M5.80666 8.70667L6.66666 7.62667L6.53333 7.46667C6.48069 7.39375 6.41385 7.33224 6.33682 7.28583C6.25979 7.23942 6.17417 7.20907 6.08511 7.19661C5.99604 7.18416 5.90538 7.18985 5.81857 7.21335C5.73177 7.23684 5.65061 7.27766 5.57999 7.33334C5.51151 7.38836 5.45457 7.45636 5.41246 7.53346C5.37034 7.61055 5.34387 7.6952 5.33458 7.78255C5.32529 7.86991 5.33335 7.95823 5.35831 8.04246C5.38326 8.12669 5.42461 8.20515 5.47999 8.27334L5.80666 8.70667Z"
            fill="currentColor"
        />
    </svg>
);

type ProfileHeaderProps = {
    username: string;
    avatarUrl?: string;
    isVerified?: boolean;
    actions?: ReactNode;
    description?: ReactNode;
    stats?: ReactNode;
};

export const ProfileHeader = ({
    username,
    avatarUrl = '/profile/avatar.png',
    isVerified = false,
    actions,
    description,
    stats,
}: ProfileHeaderProps): React.JSX.Element => {
    return (
        <div className={css.layout}>
            <section className={css.info}>
                <div className={css.avatar}>
                    <Image
                        src={avatarUrl}
                        alt={`${username} avatar`}
                        width={AVATAR_SIZE}
                        height={AVATAR_SIZE}
                    />
                </div>

                <div className={css.content}>
                    <div className={css['name-row']}>
                        <h1 className={css.name}>
                            <span className={css.username}>{username}</span>
                            {isVerified && <VerifiedBadge />}
                        </h1>
                        {actions && (
                            <div className={css.actions} data-profile-actions>
                                {actions}
                            </div>
                        )}
                    </div>

                    {stats && <div className={css.stats}>{stats}</div>}

                    {description && <p className={css.description}>{description}</p>}
                </div>
            </section>
        </div>
    );
};
