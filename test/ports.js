// Shared by tests that check whether something listens on a local port (node:test).
const net = require('node:net');

/** Resolves true when a connection to 127.0.0.1:port is refused (nothing listens there). */
const refused = (port) => new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port });
    s.once('connect', () => { s.destroy(); resolve(false); });
    s.once('error', (e) => resolve(e.code === 'ECONNREFUSED'));
});

module.exports = { refused };
