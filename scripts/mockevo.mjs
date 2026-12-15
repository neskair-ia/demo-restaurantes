import http from 'node:http';
import fs from 'node:fs';
const log = process.argv[2];
http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c));
  req.on('end', () => {
    fs.appendFileSync(log, JSON.stringify({ m: req.method, u: req.url, key: req.headers.apikey, b }) + '\n');
    res.setHeader('content-type', 'application/json');
    if (req.url.includes('connectionState')) return res.end(JSON.stringify({ instance: { instanceName: 'dontito', state: 'open' } }));
    res.end(JSON.stringify({ key: { id: 'x' }, status: 'PENDING' }));
  });
}).listen(9911, '127.0.0.1');
