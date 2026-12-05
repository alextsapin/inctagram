import localFont from 'next/font/local';

// Source: Google Fonts' Inter 4.001 (google/fonts@e1d6480), subset to weights 300–700.
const core = localFont({
    src: './InterVariable.woff2',
    weight: '300 700',
    variable: '--font-inter-core',
    display: 'swap',
    preload: false,
    adjustFontFallback: false,
});

const cyrillicExtended = localFont({
    src: './InterVariableCyrillicExtended.woff2',
    weight: '300 700',
    variable: '--font-inter-cyrillic-extended',
    display: 'swap',
    preload: false,
    adjustFontFallback: false,
    declarations: [
        {
            prop: 'unicode-range',
            value: 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F',
        },
    ],
});

const vietnamese = localFont({
    src: './InterVariableVietnamese.woff2',
    weight: '300 700',
    variable: '--font-inter-vietnamese',
    display: 'swap',
    preload: false,
    adjustFontFallback: false,
    declarations: [
        {
            prop: 'unicode-range',
            value: 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
        },
    ],
});

const latinExtended = localFont({
    src: './InterVariableLatinExtended.woff2',
    weight: '300 700',
    variable: '--font-inter-latin-extended',
    display: 'swap',
    preload: false,
    adjustFontFallback: false,
    declarations: [
        {
            prop: 'unicode-range',
            value: 'U+0100-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1EFF,U+2020,U+20A0-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF',
        },
    ],
});

const greek = localFont({
    src: './InterVariableGreek.woff2',
    weight: '300 700',
    variable: '--font-inter-greek',
    display: 'swap',
    preload: false,
    adjustFontFallback: false,
    declarations: [
        {
            prop: 'unicode-range',
            value: 'U+0370-03FF,U+1F00-1FFF',
        },
    ],
});

export const inter = {
    variable: `${core.variable} ${cyrillicExtended.variable} ${vietnamese.variable} ${latinExtended.variable} ${greek.variable}`,
};
