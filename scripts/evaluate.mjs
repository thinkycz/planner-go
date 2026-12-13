import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { build } from 'vite';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, cp } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production' || !process.argv.includes('--local'))
    throw Error('Evaluation requires explicit --local development mode');
const dir = await mkdtemp(join(tmpdir(), 'planner-evaluation-'));
await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    root: 'resources/js/evaluation',
    build: { target: 'esnext', outDir: dir, emptyOutDir: true },
});
await cp('public/catalog', join(dir, 'catalog'), { recursive: true });
await promisify(execFile)('go', ['run', '.', 'planner:benchmark', '--report=' + join(dir, 'demo.json')], {
    env: { ...process.env, OPENAI_API_KEY: '', APP_ENV: 'local' },
});
const types = {
    '.json': 'application/json',
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.glb': 'model/gltf-binary',
    '.webp': 'image/webp',
    '.ttf': 'font/ttf',
};
const server = createServer(async (req, res) => {
    const file = req.url === '/' ? '/index.html' : req.url;
    if (
        req.method !== 'GET' ||
        req.headers.host !== '127.0.0.1:8139' ||
        !/^\/[a-zA-Z0-9_./-]+$/.test(file) ||
        file.includes('..') ||
        (extname(file) === '.json' && file !== '/demo.json') ||
        !Object.hasOwn(types, extname(file))
    ) {
        res.writeHead(404).end();
        return;
    }
    try {
        const data = await readFile(join(dir, file));
        res.writeHead(200, {
            'Content-Type': types[extname(file)],
            'Content-Security-Policy':
                "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
            'Cache-Control': 'no-store',
            'Cross-Origin-Resource-Policy': 'same-origin',
        });
        res.end(data);
    } catch {
        res.writeHead(404).end();
    }
});
server.listen(8139, '127.0.0.1', () => console.log('Evaluation · http://127.0.0.1:8139'));
for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () =>
        server.close(async () => {
            await rm(dir, { recursive: true, force: true });
            process.exit();
        }),
    );
