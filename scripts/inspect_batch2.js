const fs = require('fs');
const path = require('path');

const batchDir = path.join(__dirname, '..', 'public', 'documents', 'Batch-RQM49-0141');
const dirs = fs.readdirSync(batchDir).filter(f => fs.statSync(path.join(batchDir, f)).isDirectory());

console.log(`Found ${dirs.length} student folders in Batch-RQM49-0141:\n`);

dirs.forEach((dir, idx) => {
  const fullPath = path.join(batchDir, dir);
  const files = fs.readdirSync(fullPath).filter(f => !fs.statSync(path.join(fullPath, f)).isDirectory());
  console.log(`${idx + 1}. [${dir}] - ${files.length} images: ${files.join(', ')}`);
});
