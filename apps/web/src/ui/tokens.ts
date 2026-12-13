import type { ThemeConfig } from 'antd';

/**
 * The single source of truth for Acornary's visual language.
 *
 * `tokens.ts` feeds both the generated CSS variables (`cssVariables`, mirrored in
 * `tokens.css`) and Ant Design's ThemeConfig (`antThemeFromTokens`). Ant needs real
 * color values, not `var()`, so both consumers read from this object.
 */
export const tokens = {
  colors: {
    paper: '#F6F8FB',
    surface: '#FFFFFF',
    surfaceRaised: '#FFFFFF',
    ink: '#17212E',
    ink2: '#334358',
    muted: '#536275',
    line: '#E3E8EF',
    lineStrong: '#73829A',
    accent: '#2455EB',
    accentHover: '#2048C4',
    accentSoft: '#EBF1FF',
    accentActive: '#173798',
    complete: '#C5F65B',
    completeInk: '#192915',
    success: '#165D4D',
    successSoft: '#DCFAE9',
    warning: '#804500',
    warningSoft: '#FFF0CE',
    danger: '#AD2534',
    dangerSoft: '#FFE8EC',
    info: '#2048C4',
    infoSoft: '#EBF1FF',
    catFood: '#FFEADB',
    catFoodInk: '#A53E0D',
    catClothing: '#F0E9FF',
    catClothingInk: '#6C3CC2',
    catDevice: '#E3EFFF',
    catDeviceInk: '#2058AD',
    catCleaning: '#D9F8F3',
    catCleaningInk: '#066860',
    catNeutral: '#EAF0F7',
    catNeutralInk: '#455970',
  },
  fonts: {
    sans: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    display:
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
  },
  spacing: {
    1: 4,
    2: 8,
    3: 12,
    4: 16,
    5: 24,
    6: 32,
    7: 48,
  },
  controls: {
    sm: 32,
    md: 38,
    touch: 44,
  },
  rows: {
    desktop: 64,
    mobile: 72,
  },
  radii: {
    control: 8,
    panel: 12,
    pill: 999,
  },
  type: {
    display: { fontSize: 26, lineHeight: 1.25, fontWeight: 600 },
    title: { fontSize: 20, lineHeight: 1.3, fontWeight: 600 },
    row: { fontSize: 16, lineHeight: 1.35, fontWeight: 600 },
    body: { fontSize: 14, lineHeight: 1.5, fontWeight: 400 },
    micro: { fontSize: 12, lineHeight: 1.4, fontWeight: 500 },
    eyebrow: { fontSize: 12, lineHeight: 1.2, fontWeight: 600 },
  },
  motion: {
    fast: '120ms',
    base: '180ms',
    easing: 'cubic-bezier(.2,.8,.2,1)',
  },
  widths: {
    list: 1120,
    detail: 840,
    settings: 720,
  },
  sheets: {
    narrow: 480,
    wide: 560,
  },
} as const;

const colorVariableNames = {
  paper: 'paper',
  surface: 'surface',
  surfaceRaised: 'surface-raised',
  ink: 'ink',
  ink2: 'ink-2',
  muted: 'muted',
  line: 'line',
  lineStrong: 'line-strong',
  accent: 'accent',
  accentHover: 'accent-hover',
  accentSoft: 'accent-soft',
  accentActive: 'accent-active',
  complete: 'complete',
  completeInk: 'complete-ink',
  success: 'success',
  successSoft: 'success-soft',
  warning: 'warning',
  warningSoft: 'warning-soft',
  danger: 'danger',
  dangerSoft: 'danger-soft',
  info: 'info',
  infoSoft: 'info-soft',
  catFood: 'cat-food',
  catFoodInk: 'cat-food-ink',
  catClothing: 'cat-clothing',
  catClothingInk: 'cat-clothing-ink',
  catDevice: 'cat-device',
  catDeviceInk: 'cat-device-ink',
  catCleaning: 'cat-cleaning',
  catCleaningInk: 'cat-cleaning-ink',
  catNeutral: 'cat-neutral',
  catNeutralInk: 'cat-neutral-ink',
} as const satisfies Record<keyof typeof tokens.colors, string>;

const colorLines = (Object.keys(tokens.colors) as Array<keyof typeof tokens.colors>).map(
  (name) => `  --ac-${colorVariableNames[name]}: ${tokens.colors[name]};`,
);

const fontLines = [
  `  --ac-font-sans: ${tokens.fonts.sans};`,
  `  --ac-font-display: ${tokens.fonts.display};`,
];

const spacingLines = Object.entries(tokens.spacing).map(
  ([step, value]) => `  --ac-space-${step}: ${value}px;`,
);

const controlLines = Object.entries(tokens.controls).map(
  ([size, value]) => `  --ac-control-${size}: ${value}px;`,
);

const rowLines = Object.entries(tokens.rows).map(
  ([size, value]) => `  --ac-row-${size}: ${value}px;`,
);

const radiusLines = Object.entries(tokens.radii).map(
  ([name, value]) => `  --ac-radius-${name}: ${value}px;`,
);

const typeLines = Object.entries(tokens.type).flatMap(([role, value]) => [
  `  --ac-text-${role}-size: ${value.fontSize}px;`,
  `  --ac-text-${role}-line-height: ${value.lineHeight};`,
  `  --ac-text-${role}-weight: ${value.fontWeight};`,
]);

const motionLines = [
  `  --ac-motion-fast: ${tokens.motion.fast};`,
  `  --ac-motion-base: ${tokens.motion.base};`,
  `  --ac-motion-easing: ${tokens.motion.easing};`,
];

const widthLines = Object.entries(tokens.widths).map(
  ([name, value]) => `  --ac-width-${name}: ${value}px;`,
);

const sheetLines = Object.entries(tokens.sheets).map(
  ([name, value]) => `  --ac-sheet-${name}: ${value}px;`,
);

/**
 * The `:root` block mirrored in `tokens.css`. Keeping both consumers on this
 * string means a token change cannot land in TypeScript without landing in CSS.
 */
export const cssVariables = [
  ':root {',
  ...colorLines,
  '',
  ...fontLines,
  '',
  ...spacingLines,
  '',
  ...controlLines,
  '',
  ...rowLines,
  '',
  ...radiusLines,
  '',
  ...typeLines,
  '',
  ...motionLines,
  '',
  ...widthLines,
  '',
  ...sheetLines,
  '}',
  '',
].join('\n');

/**
 * Maps the design tokens onto Ant Design's ThemeConfig. Ant consumes concrete
 * values, so this reads the token values directly instead of CSS variables.
 */
export function antThemeFromTokens(): ThemeConfig {
  return {
    token: {
      colorPrimary: tokens.colors.accent,
      colorPrimaryHover: tokens.colors.accentHover,
      colorPrimaryActive: tokens.colors.accentActive,
      colorPrimaryBg: tokens.colors.accentSoft,
      colorPrimaryText: tokens.colors.accentHover,
      colorPrimaryTextHover: tokens.colors.accentActive,
      colorLink: tokens.colors.accentHover,
      colorLinkHover: tokens.colors.accentActive,
      colorTextPlaceholder: tokens.colors.muted,
      colorSuccessBg: tokens.colors.successSoft,
      colorWarningBg: tokens.colors.warningSoft,
      colorErrorBg: tokens.colors.dangerSoft,
      colorInfoBg: tokens.colors.infoSoft,
      colorBgLayout: tokens.colors.paper,
      colorBgContainer: tokens.colors.surface,
      colorBgElevated: tokens.colors.surfaceRaised,
      colorText: tokens.colors.ink,
      colorTextSecondary: tokens.colors.muted,
      colorTextDescription: tokens.colors.muted,
      colorBorder: tokens.colors.lineStrong,
      colorBorderSecondary: tokens.colors.line,
      colorSuccess: tokens.colors.success,
      colorWarning: tokens.colors.warning,
      colorError: tokens.colors.danger,
      colorInfo: tokens.colors.info,
      borderRadius: tokens.radii.control,
      borderRadiusLG: tokens.radii.panel,
      fontSize: tokens.type.body.fontSize,
      controlHeight: tokens.controls.md,
      fontFamily: tokens.fonts.sans,
    },
  };
}
