/** Design tokens live in src/index.css; this file only names them. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: token('canvas'),
        sidebar: token('sidebar'),
        panel: token('panel'),
        raised: token('raised'),
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        ink: token('ink'),
        muted: token('muted'),
        faint: token('faint'),
        accent: { DEFAULT: token('accent'), hover: token('accent-hover'), ink: token('accent-ink'), soft: token('accent-soft') },
        good: token('good'),
        warn: token('warn'),
        bad: token('bad'),
        info: token('info'),
        ai: token('ai'),
        cyan: token('cyan'),
        facebook: token('facebook'),
        youtube: token('youtube'),
        // Marks in charts need more contrast with the panel than a filled button does.
        chart: token('chart'),
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', '"JetBrains Mono"', '"SF Mono"', 'Menlo', 'Consolas', '"DejaVu Sans Mono"', 'monospace'],
      },
      fontSize: {
        micro: ['0.6875rem', { lineHeight: '0.875rem' }],
        support: ['0.8125rem', { lineHeight: '1.25rem' }],
        section: ['1.125rem', { lineHeight: '1.625rem', letterSpacing: '-0.011em' }],
        title: ['1.75rem', { lineHeight: '2.125rem', letterSpacing: '-0.022em' }],
        metric: ['1.875rem', { lineHeight: '2.25rem', letterSpacing: '-0.025em' }],
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
      },
      transitionDuration: { DEFAULT: '160ms' },
      keyframes: {
        'fade-in': { from: { opacity: 0 }, to: { opacity: 1 } },
        'fade-out': { from: { opacity: 1 }, to: { opacity: 0 } },
        // `scale` and `translate` are used instead of `transform`, which already centres dialogs.
        'pop-in': { from: { opacity: 0, scale: '0.97' }, to: { opacity: 1, scale: '1' } },
        'pop-out': { from: { opacity: 1, scale: '1' }, to: { opacity: 0, scale: '0.98' } },
        'slide-in': { from: { translate: '100% 0' }, to: { translate: '0 0' } },
        'slide-out': { from: { translate: '0 0' }, to: { translate: '100% 0' } },
        shimmer: { from: { backgroundPosition: '200% 0' }, to: { backgroundPosition: '-200% 0' } },
      },
      animation: {
        'fade-in': 'fade-in 160ms ease-out',
        'fade-out': 'fade-out 130ms ease-in',
        'pop-in': 'pop-in 170ms cubic-bezier(0.2, 0.9, 0.3, 1)',
        'pop-out': 'pop-out 130ms ease-in',
        'slide-in': 'slide-in 220ms cubic-bezier(0.2, 0.9, 0.3, 1)',
        'slide-out': 'slide-out 170ms ease-in',
        shimmer: 'shimmer 1.8s linear infinite',
      },
    },
  },
  plugins: [],
}
