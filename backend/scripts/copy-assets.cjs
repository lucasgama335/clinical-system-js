const fs = require('node:fs');
const path = require('node:path');

const sourceDir = path.resolve(__dirname, '..', 'src', 'assets');
const targetDir = path.resolve(__dirname, '..', 'dist', 'src', 'assets');

if (fs.existsSync(sourceDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    fs.cpSync(sourceDir, targetDir, { recursive: true });
}
