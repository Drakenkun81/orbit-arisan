import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const port = process.env.PORT || 8080;
createServer(async (req, res) => {
  const path = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  try {
    const body = await readFile(new URL('../public' + path, import.meta.url));
    res.writeHead(200, { 'content-type': path.endsWith('.json') ? 'application/json' : 'text/html' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, () => console.log('OrbitArisan dashboard http://localhost:' + port));
