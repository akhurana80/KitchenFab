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
        muted:    '#555555',
        primary:  '#E23744',
        success:  '#34C759',
        warning:  '#FF9F0A',
        amber:    '#d97706',
        info:     '#0A84FF',
        purple:   '#BF5AF2',
        orange:   '#FF6B35',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
