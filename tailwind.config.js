// Default Tailwind breakpoints only. Rebuild CSS with tools/build-css.sh.
// Colors, radius and shadow read the design tokens in assets/input.css, so the light and dark themes switch by changing variables only.
const v = (n) => `var(--${n})`;
const scale = (name, steps) => Object.fromEntries(steps.map((s) => [s, v(`${name}-${s}`)]));
module.exports = {
  content: ['./index.html', './licenses/*.html', './contact/*.html', './privacy/*.html', './about/*.html', './tools/**/*.html', './tools/**/*.js', './assets/*.js'],
  theme: {
    extend: {
      colors: {
        canvas: v('canvas'), surface: v('surface'), fg: v('fg'),
        stone: scale('stone', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        accent: { DEFAULT: v('accent'), hover: v('accent-hover'), fg: v('accent-fg'), ink: v('accent-ink'), soft: v('accent-soft') },
        red: scale('red', [50, 700, 800, 900]),
        amber: scale('amber', [50, 700, 900]),
      },
      borderRadius: { DEFAULT: v('radius-sm'), md: v('radius-sm'), lg: v('radius'), xl: v('radius-lg') },
      boxShadow: { sm: v('shadow-sm'), md: v('shadow-md') },
      fontSize: {
        sm: ['var(--text-sm)', '1.45'], base: ['var(--text-base)', '1.6'], lg: ['var(--text-lg)', '1.5'],
        xl: ['var(--text-xl)', '1.35'], '2xl': ['var(--text-2xl)', '1.25'], '3xl': ['var(--text-3xl)', '1.15'], '4xl': ['var(--text-4xl)', '1.1'],
      },
    },
  },
  plugins: [],
};
