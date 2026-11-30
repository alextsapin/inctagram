'use client';

import { useRef, useState } from 'react';

import Image from 'next/image';
import type { Area, Point } from 'react-easy-crop';

import { AVATAR_FORMAT_ERROR_MESSAGE } from '@/entities/profile';
import imageOutline from '@/shared/assets/image-outline.svg';
import { getCroppedImage, type PhotoRules, validatePhoto } from '@/shared/lib';
import { Button } from '@/shared/ui/button';
import { Modal } from '@/shared/ui/modal';
import { PhotoCropper } from '@/shared/ui/photo-cropper';

import css from './add-photo-modal.module.scss';

const ADD_PHOTO_MODAL_WIDTH = 492;
const ICON_SIZE = 48;
const AVATAR_MAX_SIZE_MB = 1;
const INITIAL_CROP: Point = { x: 0, y: 0 }; // фото по центру, без сдвига
const INITIAL_ZOOM = 1; // без приближения

// Правила для аватара: у каждой ошибки свой текст из макета.
// Бэкенд принимает ещё и webp — только для аватара, посты остаются на общем списке
const AVATAR_PHOTO_RULES: PhotoRules = {
    maxSizeMb: AVATAR_MAX_SIZE_MB,
    // Тот же текст, что и для серверного 400: причина одна — формат файла
    formatError: AVATAR_FORMAT_ERROR_MESSAGE,
    sizeError: `Photo size must be less than ${AVATAR_MAX_SIZE_MB} MB!`,
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
};

type SelectedPhoto = {
    url: string; // временная ссылка на файл из URL.createObjectURL
    type: string; // image/png или image/jpeg
};

type AddPhotoModalProps = {
    open: boolean;
    onClose: () => void;
    // Получает уже обрезанное фото. Промис завершается, когда фото сохранено:
    // пока он не завершён, кнопка Save неактивна
    onSave: (photo: Blob) => Promise<void>;
};

export const AddPhotoModal = ({
    open,
    onClose,
    onSave,
}: AddPhotoModalProps): React.JSX.Element => {
    const inputRef = useRef<HTMLInputElement>(null);

    const [photo, setPhoto] = useState<SelectedPhoto | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [croppedArea, setCroppedArea] = useState<Area | null>(null);
    // Сдвиг и приближение фото под кругом. PhotoCropper их не хранит, поэтому храним здесь
    const [crop, setCrop] = useState<Point>(INITIAL_CROP);
    const [zoom, setZoom] = useState(INITIAL_ZOOM);

    // Окно закрывается: всё сбрасываем, чтобы в следующий раз оно открылось пустым.
    // revokeObjectURL освобождает память, которую браузер держал под временную ссылку
    const handleClose = (): void => {
        if (photo) {
            URL.revokeObjectURL(photo.url);
        }

        // Окно после закрытия остаётся на странице вместе с полем выбора файла,
        // и поле помнит последний файл. Если его не очистить, после повторного открытия
        // тот же файл выбрать не получится: браузер не сообщит о выборе, раз файл не изменился
        if (inputRef.current) {
            inputRef.current.value = '';
        }

        setPhoto(null);
        setError(null);
        setIsSaving(false);
        setCroppedArea(null);
        setCrop(INITIAL_CROP);
        setZoom(INITIAL_ZOOM);
        onClose();
    };

    // Кнопка «Select from Computer» нажимает спрятанный <input type="file">
    const openFileDialog = (): void => {
        inputRef.current?.click();
    };

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
        const file = event.target.files?.[0];

        if (!file) return;

        const validationError = validatePhoto(file, AVATAR_PHOTO_RULES);

        if (validationError) {
            setError(validationError);

            return;
        }

        setError(null);
        setPhoto({ url: URL.createObjectURL(file), type: file.type });
    };

    const handleSave = async (): Promise<void> => {
        // Кнопка Save видна только с фото, а croppedArea появляется через мгновение,
        // как только фото отрисовалось под кругом. Проверка нужна и для TypeScript
        if (!photo || !croppedArea || isSaving) return;

        setIsSaving(true);
        setError(null);

        try {
            const croppedPhoto = await getCroppedImage(
                photo.url,
                croppedArea,
                photo.type,
            );

            // onSave загружает фото на сервер и завершается, когда запрос закончен
            await onSave(croppedPhoto);
            // handleClose сбрасывает isSaving вместе с остальным стейтом
            handleClose();
        } catch (error) {
            // Ошибку загрузки родитель уже привёл к тексту для пользователя
            setError(
                error instanceof Error && error.message
                    ? error.message
                    : 'Failed to save the photo. Please try again',
            );
            // Окно остаётся открытым, поэтому isSaving сбрасываем здесь
            setIsSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            // Пока идёт запрос, окно не закрывается ни одним путём:
            // крестик, Esc, клик по фону и onCancel в Modal вызывают этот же onClose
            onClose={() => {
                if (!isSaving) handleClose();
            }}
            title="Add a Profile Photo"
            width={ADD_PHOTO_MODAL_WIDTH}
            // Кнопка Save есть только после выбора фото
            actions={
                photo && (
                    <Button onClick={handleSave} disabled={isSaving}>
                        Save
                    </Button>
                )
            }
        >
            <div className={css.content}>
                {error && (
                    <p className={css.error} role="alert">
                        <b>Error!</b> {error}
                    </p>
                )}

                {photo ? (
                    <div className={css.crop}>
                        <PhotoCropper
                            image={photo.url}
                            crop={crop}
                            zoom={zoom}
                            onCropChange={setCrop}
                            onZoomChange={setZoom}
                            onCropComplete={setCroppedArea}
                            cropShape="round"
                            className={css.cropper}
                        />
                    </div>
                ) : (
                    <>
                        <div className={css.placeholder}>
                            <Image
                                src={imageOutline}
                                alt=""
                                width={ICON_SIZE}
                                height={ICON_SIZE}
                            />
                        </div>

                        <Button onClick={openFileDialog}>Select from Computer</Button>

                        <input
                            ref={inputRef}
                            type="file"
                            accept={AVATAR_PHOTO_RULES.allowedTypes?.join(', ')}
                            className={css.input}
                            onChange={handleFileChange}
                        />
                    </>
                )}
            </div>
        </Modal>
    );
};
