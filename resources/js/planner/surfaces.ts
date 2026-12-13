import * as T from 'three';
export function planks() {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;
    const ctx = tile.getContext('2d')!;
    ctx.fillStyle = '#bcad98';
    ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 12; row++) {
        const offset = (row * 113) % 256;
        for (let x = -offset; x < 512; x += 256) {
            const v = 239 + ((row * 31 + x + 512) % 16);
            ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
            ctx.fillRect(x, (row * 512) / 12, 255.3, 512 / 12 - 0.65);
            for (let j = 0; j < 20; j++) {
                ctx.fillStyle = 'rgba(141,109,66,.055)';
                ctx.fillRect(x + ((j * 73) % 112), (row * 512) / 12 + 2 * j, 90 + ((j * 29) % 50), 0.7);
            }
        }
    }
    const texture = new T.CanvasTexture(tile);
    texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(0.4, 0.4);
    texture.anisotropy = 4;
    return texture;
}

export function tiles() {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 256;
    const ctx = tile.getContext('2d')!;
    ctx.fillStyle = '#b9b6b1';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(1, 1, 254, 254);
    const map = new T.CanvasTexture(tile);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(1 / 0.6, 1 / 0.6);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}
export function texture(kind: string) {
    if (['Oak', 'Walnut', 'Parquet'].includes(kind)) return planks();
    if (kind === 'Tile') return tiles();
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(0, 0, 256, 256);
    if (kind === 'Brick') {
        ctx.fillStyle = '#888';
        for (let i = 0; i < 8; i++) {
            ctx.fillRect(0, i * 32, 256, 2);
            for (let j = 0; j < 4; j++) ctx.fillRect(j * 64 + (i % 2) * 32, i * 32, 2, 32);
        }
    } else if (kind === 'Marble') {
        for (let j = 0; j < 6; j++) {
            ctx.beginPath();
            for (let x = 0; x <= 256; x++) ctx.lineTo(x, 42 * j + 12 * Math.sin(x / 16 + j) + 4 * Math.cos(x / 4 + j));
            ctx.strokeStyle = '#c2bfb988';
            ctx.stroke();
        }
    } else if (kind === 'Fabric') {
        ctx.fillStyle = '#b8b8b8';
        for (let j = 0; j < 256; j += 4) {
            ctx.fillRect(j, 0, 1, 256);
            ctx.fillRect(0, j, 256, 1);
        }
    } else {
        let seed = 413;
        const rand = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        ctx.fillStyle = kind === 'Concrete' ? '#7776' : '#7772';
        for (let j = 0; j < 14000; j++) ctx.fillRect(rand() * 256, rand() * 256, 1, 1);
    }
    const map = new T.CanvasTexture(c);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}
