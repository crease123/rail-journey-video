const { createServer } = require('node:http');
const { createReadStream } = require('node:fs');
const { stat } = require('node:fs/promises');
const { resolve, sep, extname } = require('node:path');

const web = resolve(__dirname, 'web');
const vendor = new Map([
  ['/vendor/maplibre-gl.js', resolve(__dirname, 'node_modules/maplibre-gl/dist/maplibre-gl.js')],
  ['/vendor/maplibre-gl.css', resolve(__dirname, 'node_modules/maplibre-gl/dist/maplibre-gl.css')],
  ['/vendor/three.module.js', resolve(__dirname, 'node_modules/three/build/three.module.js')]
]);
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.jpg':'image/jpeg', '.png':'image/png'};

createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const local = resolve(web, `.${path === '/' ? '/index.html' : path}`);
    const file = vendor.get(path) ?? local;
    if ((!vendor.has(path) && !local.startsWith(web + sep)) || !(await stat(file)).isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {'Content-Type':types[extname(file)] ?? 'application/octet-stream'});
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
}).listen(Number(process.env.RAIL_PORT || 17801), '127.0.0.1', function () {
  console.log(`http://127.0.0.1:${this.address().port}/`);
});
