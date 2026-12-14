const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');
const execute = promisify(execFile);

async function runEngine(operation, signal) {
  const { app } = require('electron');
  const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'dist');
  const binary = path.join(root, 'engine', 'DiagEngine.exe');
  const { stdout } = await execute(binary, [operation], {
    windowsHide: true,
    signal,
    timeout: operation === 'repair' ? 0 : 30000
  });
  return JSON.parse(stdout);
}

module.exports = { runEngine };
