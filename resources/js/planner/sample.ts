import { blank, furniture, id, rooms, finish } from './model';
export function sample(cs: boolean) {
    const p = blank(cs ? 'Byt se zahradou' : 'Garden apartment');
    const walls = [
        [0, 0, 10, 0],
        [10, 0, 10, 7],
        [10, 7, 0, 7],
        [0, 7, 0, 0],
        [6, 0, 6, 7],
        [6, 4, 10, 4],
    ];
    p.walls = walls.map(([x, y, u, v]) => ({
        a: { x, y },
        b: { x: u, y: v },
        id: id(),
        width: 0.16,
        height: 2.8,
        color: '#efece5',
    }));
    function cut(n: number, at: number, width: number, kind = 'Window') {
        const door = kind === 'Door';
        p.openings.push({
            id: id(),
            wall: p.walls[n].id,
            at,
            width,
            kind,
            height: door ? 2.16 : 1.55,
            sill: door ? 0 : 0.78,
        });
    }
    cut(0, 3, 2.4);
    cut(0, 8, 2);
    cut(1, 5.6, 1);
    cut(2, 5.1, 1, 'Door');
    cut(2, 8, 2.5);
    cut(3, 3, 2.2);
    cut(4, 3.2, 1, 'Door');
    cut(4, 5.35, 0.95, 'Door');
    function add(k: string, x: number, y: number, angle = 0) {
        p.items.push({ ...furniture(k, { x, y }), angle });
    }
    add('Rug', 2.45, 4.95);
    add('Sofa', 2.45, 4);
    add('Table', 2.45, 5.15);
    Object.assign(p.items.at(-1)!, { width: 1.2, depth: 0.58, height: 0.4 });
    add('Plant', 0.65, 6.42);
    add('Lamp', 0.85, 3.92);
    add('Table', 3.65, 1.65);
    for (const x of [3.15, 4.15]) {
        add('Chair', x, 0.92);
        add('Chair', x, 2.38, 180);
    }
    for (let i = 0; i < 3; i++) add(['Fridge', 'Cabinet', 'Stove'][i], 0.48, 0.5 + i * 0.82, 90);
    add('Bed', 8, 1.23);
    add('Wardrobe', 8.9, 3.53);
    add('Plant', 6.55, 0.65);
    add('Bath', 8.75, 6.47);
    add('Sink', 7, 4.4);
    add('Toilet', 9.4, 4.55);
    rooms(p.walls).forEach(
        (r, i) =>
            (p.rooms[r.id] = {
                ...finish,
                surface: i === 2 ? 'tile' : 'wood',
                floor: ['#efe2cf', '#e6d9bf', '#d3e2e1'][i],
                name: (cs ? ['Obývací pokoj', 'Ložnice', 'Koupelna'] : ['Living room', 'Bedroom', 'Bathroom'])[i],
            }),
    );
    return p;
}
export function shop(cs: boolean) {
    const p = blank(cs ? 'Potraviny' : 'Corner market');
    p.height = 3.2;
    p.reviewSettings = { preset: 'shop', defaultWidth: 1.2, dismissed: [] };
    p.walls = [
        [0, 0, 12, 0],
        [12, 0, 12, 9],
        [12, 9, 0, 9],
        [0, 9, 0, 0],
        [8, 0, 8, 2.7],
        [8, 2.7, 12, 2.7],
    ].map(([x, y, u, v]) => ({
        a: { x, y },
        b: { x: u, y: v },
        id: id(),
        width: 0.2,
        height: p.height,
        color: '#eeeae1',
    }));
    function cut(n: number, at: number, width: number, kind: string) {
        p.openings.push({ id: id(), wall: p.walls[n].id, at, width, kind, height: 2.4, sill: 0 });
    }
    cut(2, 2, 3.2, 'Glazing');
    cut(2, 5, 1.8, 'Passage');
    cut(2, 9, 5.4, 'Glazing');
    cut(5, 1.5, 1, 'Door');
    cut(1, 1.3, 1.2, 'Door');
    function add(kind: string, x: number, y: number, angle = 0) {
        p.items.push({ ...furniture(kind, { x, y }), angle });
    }
    for (const x of [1.3, 3, 4.7, 6.4]) add('Chiller', x, 0.55);
    for (const x of [2.4, 4.9, 7.4]) add('Gondola', x, 3.65, 90);
    for (const y of [4, 5.6, 7.2]) add('Shelf', 11.52, y, 90);
    add('Bakery', 0.55, 3.3, -90);
    add('Produce', 2.4, 7.15);
    add('Produce', 4.4, 7.15);
    add('Checkout', 9.2, 6.8);
    add('Shelf', 9.4, 0.48);
    rooms(p.walls).forEach(
        (r) =>
            (p.rooms[r.id] = {
                ...finish,
                floor: '#ded8cc',
                surface: 'tile',
                name: r.area < 15 ? (cs ? 'Sklad' : 'Storage') : cs ? 'Prodejna' : 'Shop',
            }),
    );
    return p;
}
export function cafe(cs: boolean) {
    const p = shop(cs);
    p.name = cs ? 'Kavárna' : 'Modern café';
    p.items = [];
    function add(kind: string, x: number, y: number, angle = 0) {
        p.items.push({ ...furniture(kind, { x, y }), angle });
    }
    add('ServiceBar', 3, 2);
    add('PastryCase', 5.35, 2);
    add('EspressoMachine', 2, 0.52);
    add('Plant', 0.65, 8.35);
    for (const x of [1.6, 4.2, 9.5])
        for (const y of [4.5, 7.15]) {
            add('CafeTable', x, y);
            add('CafeChair', x - 0.76, y, -90);
            add('CafeChair', x + 0.76, y, 90);
        }
    for (const f of Object.values(p.rooms))
        if (f.name === 'Shop' || f.name === 'Prodejna') {
            f.name = p.name;
            f.surface = 'wood';
        }
    return p;
}

export function house(cs: boolean) {
    const p = sample(cs);
    p.name = cs ? 'Rodinný dům' : 'Garden house';
    for (const [a, b, x, y] of [
        [10, 0, 14, 0],
        [14, 0, 14, 4],
        [14, 4, 10, 4],
    ]) {
        p.walls.push({ ...p.walls[0], id: id(), a: { x: a, y: b }, b: { x, y } });
    }
    p.openings.push(
        { ...p.openings[0], id: id(), wall: p.walls[6].id, at: 2 },
        { ...p.openings[3], id: id(), wall: p.walls[1].id, at: 2 },
    );
    p.items.push(
        furniture('SingleBed', { x: 13.2, y: 1.5 }),
        furniture('Desk', { x: 11.4, y: 3.45 }),
        furniture('OfficeChair', { x: 11.4, y: 2.55 }),
        furniture('Bookcase', { x: 11.3, y: 0.35 }),
    );
    const room = rooms(p.walls).find((r) => r.center.x > 10);
    if (room) p.rooms[room.id] = { ...finish, name: cs ? 'Pokoj pro hosty' : 'Guest room' };
    return p;
}
export function office(cs: boolean) {
    const p = sample(cs);
    p.name = cs ? 'Ateliér' : 'Design studio';
    p.items = p.items.filter((i) => i.x > 6 && i.y > 4);
    for (const x of [1.35, 4.35])
        for (const y of [1.1, 3.8]) {
            p.items.push(furniture('Desk', { x, y }), furniture('OfficeChair', { x, y: y + 0.86 }));
        }
    p.items.push(
        furniture('MeetingTable', { x: 8, y: 2 }),
        furniture('Palm', { x: 0.6, y: 6.4 }),
        furniture('Sofa', { x: 2.7, y: 6.35 }),
    );
    for (const x of [7.4, 8.6])
        for (const y of [0.95, 3.05]) p.items.push({ ...furniture('Chair', { x, y }), angle: y > 2 ? 180 : 0 });
    for (const r of rooms(p.walls))
        p.rooms[r.id] = {
            ...finish,
            name:
                r.center.x < 6
                    ? cs
                        ? 'Ateliér'
                        : 'Studio'
                    : r.center.y < 4
                      ? cs
                          ? 'Zasedací místnost'
                          : 'Meeting room'
                      : cs
                        ? 'Toaleta'
                        : 'Restroom',
        };
    return p;
}
