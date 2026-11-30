const fs = require('fs');
const path = require('path');

const profile = process.env.APP_PROFILE || 'default';
const file = path.join(__dirname, '..', 'config', profile + '.json');
if (!fs.existsSync(file)) { console.error('Startup error: no config profile ' + profile); process.exit(1); }
module.exports = { profile, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
