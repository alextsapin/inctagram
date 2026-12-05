import type { CreatePostStep } from './types';

const SMALL_WINDOW_WIDTH = 492;
const LARGE_WINDOW_WIDTH = 972;

type StepSettings = {
    title: string;
    width: number;
    // Окно по центру контента справа от сайдбара, а не экрана. В макете так стоит
    // большое окно (Filters, Publication), а маленькое (Add Photo, Cropping) по центру экрана
    centerOnContent: boolean;
    back: CreatePostStep | null; // куда ведёт стрелка «Назад»
    next: CreatePostStep | null; // куда ведёт Next
};

// Настройки всех шагов в одном месте: заголовок, ширина, место окна и соседние шаги
export const STEP_SETTINGS: Record<CreatePostStep, StepSettings> = {
    'add-photo': {
        title: 'Add Photo',
        width: SMALL_WINDOW_WIDTH,
        centerOnContent: false,
        back: null,
        next: 'cropping',
    },
    cropping: {
        title: 'Cropping',
        width: SMALL_WINDOW_WIDTH,
        centerOnContent: false,
        back: 'add-photo',
        next: 'filters',
    },
    filters: {
        title: 'Filters',
        width: LARGE_WINDOW_WIDTH,
        centerOnContent: true,
        back: 'cropping',
        next: 'publication',
    },
    publication: {
        title: 'Publication',
        width: LARGE_WINDOW_WIDTH,
        centerOnContent: true,
        back: 'filters',
        next: null,
    },
};
