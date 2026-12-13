import process from 'node:process';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 5239, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
    const page = await browser.newPage();
    page.on('pageerror', console.error);
    await page.goto('http://127.0.0.1:5239/favicon.ico');
    await page.exposeFunction(
        'saveThumb',
        async (name, data) =>
            (!process.argv[2] || process.argv.slice(2).includes(name)) &&
            writeFile('public/catalog/v2/' + name + '.webp', Buffer.from(data.split(',')[1], 'base64')),
    );
    await page.evaluate(async () => {
        const { build } = await import('/resources/js/planner/scene.ts');
        const { catalog, blank, furniture } = await import('/resources/js/planner/model.ts');
        const T = await import('/node_modules/three/build/three.module.js');
        const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
        renderer.setSize(240, 210);
        const cam = new T.OrthographicCamera(-1.14, 1.14, 1, -1, 0.01, 100);
        for (const name of Object.keys(catalog)) {
            const p = blank(''),
                i = furniture(name, { x: 0, y: 0 });
            p.items.push(i);
            const v = build(p);
            await v.ready;
            v.outside.visible = false;
            v.scene.background = null;
            v.sun.position.set(4, 6, 4);
            const y =
                name === 'Pendant'
                    ? p.height - i.height / 2
                    : name === 'MirrorCabinet'
                      ? 1.1 + i.height / 2
                      : i.height / 2;
            cam.position.set(4, y + 3.1, 6);
            cam.lookAt(0, y, 0);
            cam.zoom = 1.38 / Math.max(i.width, i.height, i.depth);
            cam.updateProjectionMatrix();
            renderer.render(v.scene, cam);
            await window.saveThumb(name, renderer.domElement.toDataURL('image/webp', 0.9));
            v.dispose();
        }
        renderer.dispose();
    });
} finally {
    await browser.close();
    await server.close();
}
