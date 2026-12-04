import Image from 'next/image';

import s from './avatar.module.scss';

type Props = {
    src: string;
    alt: string;
    size?: number;
};

// eslint-disable-next-line no-magic-numbers
export const Avatar = ({ src, alt, size = 36 }: Props): React.JSX.Element => (
    <Image src={src} alt={alt} width={size} height={size} className={s.avatar} />
);
