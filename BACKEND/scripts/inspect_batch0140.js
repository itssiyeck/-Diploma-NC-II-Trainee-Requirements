const fs = require('fs');
const path = require('path');

const batchDir = 'c:/laragon/www/OJT/public/documents/Batch-RQM49-0140';
const students = fs.readdirSync(batchDir);

const report = students.map(student => {
  const sPath = path.join(batchDir, student);
  if (!fs.statSync(sPath).isDirectory()) return null;
  const files = fs.readdirSync(sPath);
  return {
    student,
    fileCount: files.length,
    files
  };
}).filter(Boolean);

console.log(JSON.stringify(report, null, 2));
