// Internal admin console. Refuses to start without its admin backend.
const http = require('http');
const PORT = Number(process.env.PORT || 9090);
const UPSTREAM = process.env.ADMIN_UPSTREAM;
if (!UPSTREAM) { console.error('Startup error: ADMIN_UPSTREAM is not set'); process.exit(1); }
http.get(UPSTREAM + '/ping', { timeout: 5000 }, () => {
    http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<h1>Tasks admin</h1>'); })
        .listen(PORT, () => console.log('admin on ' + PORT));
}).on('error', (e) => { console.error('Startup error: admin backend ' + UPSTREAM + ' not reachable: ' + e.message); process.exit(1); });
