/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      opacity: {
        8: '0.08',
        12: '0.12'
      },
      spacing: {
        68: '17rem',
        76: '19rem'
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        '2xs': '0 1px 1px 0 rgb(0 0 0 / 0.04)'
      },
      backdropBlur: {
        xs: '2px'
      }
    }
  },
  plugins: []
}
