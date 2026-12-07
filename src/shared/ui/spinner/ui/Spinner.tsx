import s from './spinner.module.scss';

const DEFAULT_SIZE = 20;

type SpinnerProps = {
    size?: number; // ширина и высота кольца в пикселях
    color?: 'light' | 'accent'; // белое кольцо или фиолетовое, в цвет акцента
};

// Крутящееся кольцо: показывает, что что-то загружается.
// Скринридеру не нужно: подпись о загрузке, если она нужна, даёт родитель
export const Spinner = ({
    size = DEFAULT_SIZE,
    color = 'light',
}: SpinnerProps): React.JSX.Element => {
    const spinnerClass = color === 'accent' ? `${s.spinner} ${s.accent}` : s.spinner;

    return (
        <span
            className={spinnerClass}
            style={{ width: size, height: size }}
            aria-hidden="true"
        />
    );
};
