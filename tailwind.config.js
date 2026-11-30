/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        slate: {
          950: '#07100e',
          900: '#0b1714',
          800: '#13221d',
          700: '#24352e',
          600: '#3b4c44',
          500: '#64776e',
          400: '#8fa39a',
          300: '#b6c6be',
          200: '#d5e0da',
          100: '#e9f0ec',
          50: '#f5f9f6',
        },
        purple: {
          50: '#f7fee7',
          100: '#ecfccb',
          200: '#d9f99d',
          300: '#bef264',
          400: '#a3e635',
          500: '#84cc16',
          600: '#65a30d',
          700: '#4d7c0f',
          800: '#3f6212',
          900: '#365314',
          950: '#1a2e05',
        },
        fuchsia: {
          400: '#5eead4',
          500: '#2dd4bf',
          600: '#14b8a6',
        },
        brand: {
          purple: '#bef264',
          orange: '#fb923c',
          cyan: '#2dd4bf',
          emerald: '#34d399',
          rose: '#fb7185',
          amber: '#fbbf24',
        },
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
      backgroundImage: {
        'hero-gradient': 'linear-gradient(145deg, #07100e 0%, #0b1714 48%, #10231c 100%)',
        'glow-purple': 'radial-gradient(ellipse at center, rgba(190,242,100,0.12) 0%, transparent 70%)',
      },
      boxShadow: {
        'glow-purple': '0 10px 30px rgba(132,204,22,0.12)',
        'glow-emerald': '0 10px 30px rgba(52,211,153,0.12)',
        'card': '0 18px 50px rgba(0,0,0,0.28), 0 1px 0 rgba(255,255,255,0.03) inset',
        'dock': '0 18px 50px rgba(0,0,0,0.42), 0 1px 0 rgba(255,255,255,0.06) inset',
      },
      animation: {
        'float': 'float 6s ease-in-out infinite',
        'slide-up': 'slideUp 0.3s ease-out',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
