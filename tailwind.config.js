/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#FAF8F5',
        ink: '#2C2623',
        muted: '#7C726A',
        borderWarm: '#EAE4DC',
        accent: {
          DEFAULT: '#D96B43',
          hover: '#C45932',
          soft: '#FDF1EC',
        },
        sage: {
          DEFAULT: '#4F826B',
          soft: '#EDF5F0',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif',
        ],
        serif: ['"Songti SC"', '"Noto Serif SC"', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
