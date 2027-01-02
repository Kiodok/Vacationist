'use strict';

const fs = require('fs');
const path = require('path');

const target = path.join(
  __dirname,
  '..',
  '..',
  'node_modules',
  '@informalsystems',
  'quint',
  'dist',
  'src',
  'download.js',
);

if (!fs.existsSync(target)) {
  process.exit(0);
}

const OLD_LINE =
  'await (0, promises_1.pipeline)(fs_1.default.createReadStream(archive), tar.extract({ cwd: unpackDir, strict: true }));';
const NEW_LINE =
  'await tar.extract({ file: archive, cwd: unpackDir, strict: true });';

const src = fs.readFileSync(target, 'utf8');

if (src.includes(NEW_LINE)) {
  process.exit(0);
}

if (!src.includes(OLD_LINE)) {
  console.warn(
    `[patch-quint-tar8] Expected line not found in ${target}; skipping patch (check upstream @informalsystems/quint version).`,
  );
  process.exit(0);
}

fs.writeFileSync(target, src.replace(OLD_LINE, NEW_LINE), 'utf8');
