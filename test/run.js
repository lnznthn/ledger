// Runs every test: node test/run.js. One part only: node test/run.js files | scripts | app.
const { spawnSync } = require('child_process'), path = require('path');
const only = process.argv[2], parts = ['files', 'scripts', 'app'].filter(p => !only || p === only);
if (!parts.length) { console.log('Parts: files, scripts, app'); process.exit(2); }
const bad = parts.filter(p => spawnSync(process.execPath, [path.join(__dirname, p + '.test.js')], { stdio: 'inherit' }).status !== 0);
console.log(bad.length ? '\nNOT SAFE TO RELEASE: ' + bad.join(', ') + ' failed' : '\nALL TESTS PASS' + (only ? ' (' + only + ' only)' : ''));
process.exit(bad.length ? 1 : 0);
