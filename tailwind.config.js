// Default Tailwind breakpoints only. Rebuild CSS with tools/build-css.sh.
module.exports = {
  content: ['./index.html', './licenses/*.html', './tools/**/*.html', './tools/**/*.js', './assets/*.js'],
  theme: { extend: {} },
  plugins: [],
};
