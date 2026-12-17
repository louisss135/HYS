// Builds the single standalone index.html from src/ (Three.js bundled inline).
const esbuild = require('esbuild');
const fs = require('fs');
const dev = process.argv.includes('--dev');
const res = esbuild.buildSync({
  entryPoints: ['src/main.js'], bundle: true, format: 'iife', write: false,
  minify: !dev, sourcemap: false, target: ['es2020'], legalComments: 'none',
});
let js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync('src/style.css', 'utf8');
const tpl = fs.readFileSync('src/template.html', 'utf8');
const html = tpl.replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
fs.writeFileSync('index.html', html);
console.log('index.html', (html.length / 1024).toFixed(0) + ' KB');
