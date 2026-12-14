/*
 * Génère dev/preview.html à partir de renderer/index.html :
 * chemins réécrits vers ../renderer/ + API Electron simulée injectée.
 * Usage : node dev/make-preview.js [chemin-json-donnees]
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');

const jsonPath = process.argv[2];
if (jsonPath) {
  const json = fs.readFileSync(jsonPath, 'utf8').replace(/^﻿/, '');
  fs.writeFileSync(path.join(__dirname, 'mock-data.js'),
    'window.__MOCK_DATA__ = ' + json.trim() + ';\n', 'utf8');
}

html = html
  .replace(/href="css\//g, 'href="../renderer/css/')
  .replace(/src="js\//g, 'src="../renderer/js/')
  .replace('<title>diagPC</title>', '<title>diagPC — aperçu dev</title>')
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/, '')
  .replace('<script src="../renderer/js/vendors.js"></script>',
    '<script src="mock-data.js"></script>\n  <script src="mock-api.js"></script>\n  <script src="../renderer/js/vendors.js"></script>');

fs.writeFileSync(path.join(__dirname, 'preview.html'), html, 'utf8');
console.log('dev/preview.html généré');
