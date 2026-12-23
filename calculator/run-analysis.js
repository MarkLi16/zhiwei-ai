const { buildAnalysis, buildReading } = require('./local-analysis.js');
const chart = require('./chart.json');

const analysis = buildAnalysis(chart);
const reading = buildReading(chart, analysis, 2026);

console.log(JSON.stringify(analysis, null, 2));
console.log('\n=== LONG READING ===\n');
console.log(reading);
