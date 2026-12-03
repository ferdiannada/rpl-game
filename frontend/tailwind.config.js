/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ["'Plus Jakarta Sans'", 'Roboto', "'Segoe UI'", 'system-ui', 'sans-serif'],
        mono: ["'IBM Plex Mono'", 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        tray: 'var(--bg-tray)',
        edge: 'var(--border-edge)',
        frame: 'var(--border-frame)',
        ink: 'var(--text-primary)',
        muted: 'var(--text-secondary)',
        telemetry: {
          DEFAULT: 'var(--color-telemetry)',
          text: 'var(--color-telemetry-text)',
          soft: 'var(--color-telemetry-soft)',
        },
        signal: {
          DEFAULT: '#C2410C',
          hover: '#9A3412',
        },
        verified: {
          DEFAULT: 'var(--color-verified)',
          text: 'var(--color-verified-text)',
          soft: 'var(--color-verified-soft)',
        },
        fault: {
          DEFAULT: 'var(--color-fault)',
          text: 'var(--color-fault-text)',
          soft: 'var(--color-fault-soft)',
        },
      },
    },
  },
  plugins: [],
};
