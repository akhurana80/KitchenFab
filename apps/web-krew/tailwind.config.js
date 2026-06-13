/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg:       '#0A0A0A',
        surface:  '#141414',
        card:     '#1E1E1E',
        border:   '#2A2A2A',
        text:     '#FFFFFF',
        sub:      '#A0A0A0',
        muted:    '#6B6B76',
        primary:  '#E23744',
        success:  '#34C759',
        warning:  '#FF9F0A',
        amber:    '#d97706',
        info:     '#0A84FF',
        purple:   '#BF5AF2',
        orange:   '#FF6B35',
        indigo:   '#6366F1',
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,0,0,0.4), 0 4px 16px -8px rgba(0,0,0,0.5)',
        lift: '0 8px 24px -8px rgba(0,0,0,0.6)',
      },
    },
  },
  plugins: [],
};
