'use client';

import { useState } from 'react';

import type { DateRange } from '@daypicker/react';
import { Controller, useForm } from 'react-hook-form';

import { DatePicker, DateRangePicker } from '@/shared/ui/date-picker';
import { Modal } from '@/shared/ui/modal';

const RESET_YEAR = 1995;

const PickerFixture = (): React.JSX.Element => {
    const [range, setRange] = useState<DateRange>();
    const [changes, setChanges] = useState(0);
    const [open, setOpen] = useState(true);
    const {
        control,
        reset,
        formState: { isDirty },
    } = useForm<{ date: Date | null }>({
        defaultValues: { date: null },
    });

    return (
        <>
            <DateRangePicker id="range" value={range} onChange={setRange} />
            <DatePicker
                id="disabled"
                onChange={() => setChanges(count => count + 1)}
                disabled
            />
            <Modal open={open} onClose={() => setOpen(false)} title="Date">
                <Controller
                    control={control}
                    name="date"
                    render={({ field }) => (
                        <DatePicker
                            value={field.value ?? undefined}
                            id="single"
                            onChange={date => {
                                setChanges(count => count + 1);
                                field.onChange(date ?? null);
                            }}
                        />
                    )}
                />
                <output id="state">{JSON.stringify({ changes, isDirty })}</output>
                <button
                    type="button"
                    id="reset"
                    onClick={() => reset({ date: new Date(RESET_YEAR, 0, 1) })}
                >
                    Reset
                </button>
            </Modal>
        </>
    );
};

export default PickerFixture;
