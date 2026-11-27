const fs = require('fs');
const path = require('path');

const batchDir = path.join('C:', 'laragon', 'www', 'OJT', 'public', 'documents', 'Batch-RQM49-0141');
const trainees = fs.readdirSync(batchDir).filter(f => fs.statSync(path.join(batchDir, f)).isDirectory());

console.log(JSON.stringify(trainees, null, 2));
