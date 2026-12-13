import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SlidersHorizontal } from 'lucide-react';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { id, type Plan, blocked, bounds, inside, rooms, usePlan } from './model';
import { build } from './scene';
import type { Translate } from './Drawing';
export default function View({
    mode,
    t,
    objects,
    reset,
    readonly,
    capture,
}: {
    capture: React.RefObject<((size: number) => Promise<Blob>) | null>;
    mode: string;
    t: Translate;
    objects: boolean;
    reset: number;
    readonly: boolean;
}) {
    const p = usePlan((s) => s.plan),
        host = useRef<HTMLDivElement>(null);
    const [time, light] = useState(75),
        [room, setRoom] = useState(0),
        [cut, toggle] = useState(true),
        [failed, fail] = useState(false);
    const [speed, pace] = useState(2.5),
        [eye, height] = useState(1.58),
        [quality, graphics] = useState('Auto'),
        [direction, turn] = useState(34),
        [power, lamps] = useState(true),
        [options, settingsOpen] = useState(false);
    const map = useRef<HTMLCanvasElement>(null),
        restore = useRef(false),
        position = useRef({ x: 0, y: 0, yaw: 0, pitch: 0 }),
        jump = useRef<(x: number, y: number, yaw?: number, pitch?: number) => void>(() => {});
    const views = p.views ?? [],
        start = Math.max(
            0,
            views.findIndex((v) => v.id === p.tourStart),
        );
    const [index, focus] = useState(start),
        [playing, play] = useState(false),
        [obstructed, warn] = useState(false);
    const title = (i: number) => views[i]?.name || t('View ', 'Pohled ') + (i + 1);
    function modify(change: (d: Plan) => void) {
        play(false);
        restore.current = true;
        usePlan.getState().edit(change);
    }
    function go(n: number) {
        const i = (n + views.length) % views.length,
            v = views[i];
        if (!v) return;
        focus(i);
        jump.current(v.x, v.y, v.yaw, v.pitch);
    }
    useEffect(() => {
        play(false);
        focus(start);
        warn(false);
    }, [mode, p]);
    useEffect(() => {
        if (!playing) return;
        const timer = setTimeout(() => {
            if (index >= views.length - 1) play(false);
            else go(index + 1);
        }, 4800);
        return () => clearTimeout(timer);
    }, [index, playing, views.length]);
    const joystick = useRef({ x: 0, y: 0 }),
        settings = useRef({ mode, time, room, cut, objects, reset, speed, eye, quality, direction, power });
    useEffect(() => {
        settings.current = { mode, time, room, cut, objects, reset, speed, eye, quality, direction, power };
    }, [mode, time, room, cut, objects, reset, speed, eye, quality, direction, power]);
    useEffect(() => {
        const el = host.current!;
        let renderer: T.WebGLRenderer;
        try {
            renderer = new T.WebGLRenderer({ antialias: true });
        } catch {
            fail(true);
            return;
        }
        const { scene, roof, walls, items, outside, sun, sky, dispose, doors, ready, indoor } = build(p);
        const canvas = renderer.domElement;
        renderer.setPixelRatio(Math.min(2, devicePixelRatio));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.autoUpdate = false;
        let lighting = '';
        void ready.then(() => (lighting = ''));
        const environment = new RoomEnvironment(),
            pmrem = new T.PMREMGenerator(renderer),
            env = pmrem.fromScene(environment);
        scene.environment = env.texture;
        scene.environmentIntensity = 0.14;
        environment.dispose();
        pmrem.dispose();

        const bg = scene.background as T.Color;
        const twilight = new T.Color('#343756'),
            targetVelocity = new T.Vector2();
        renderer.shadowMap.type = T.PCFShadowMap;
        el.append(canvas);
        const cam = new T.PerspectiveCamera(54, 1, 0.025, 1500),
            control = new OrbitControls(cam, canvas);
        let composer: EffectComposer | undefined, ao: SSAOPass | undefined, output: OutputPass | undefined;
        let profile = '',
            average = 16,
            ticks = 0;
        function resolution(ratio: number) {
            renderer.setPixelRatio(ratio);
            renderer.setSize(el.clientWidth, el.clientHeight);
            composer?.setPixelRatio(ratio);
            composer?.setSize(el.clientWidth, el.clientHeight);
        }
        control.enableDamping = true;
        control.maxPolarAngle = Math.PI * 0.49;
        const b = bounds(p),
            cx = b.x + b.w / 2,
            cz = b.y + b.h / 2,
            s = Math.max(b.w, b.h, 4),
            rs = rooms(p.walls);
        Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, far: s * 6 });
        sun.shadow.camera.updateProjectionMatrix();
        sun.target.position.set(cx, 0, cz);
        const obs = new ResizeObserver(() => {
            cam.aspect = el.clientWidth / Math.max(1, el.clientHeight);
            cam.updateProjectionMatrix();
            renderer.setSize(el.clientWidth, el.clientHeight);
            composer?.setSize(el.clientWidth, el.clientHeight);
        });
        obs.observe(el);
        let yaw = 0,
            pitch = 0,
            drag = false,
            last = performance.now(),
            key = '',
            progress = 1;
        const velocity = new T.Vector2(),
            ray = new T.Raycaster(),
            pointer = new T.Vector2();
        let turnTo: { yaw: number; pitch: number; dy: number; dp: number } | undefined;
        let pressed = new T.Vector2();
        const free = (x: number, y: number) => !blocked({ x, y }, p, settings.current.objects, doors);
        jump.current = (x, y, angle, look) => {
            const available = free(x, y);
            warn(!available);
            if (!available) return;
            velocity.set(0, 0);
            const steps = Math.min(1500, Math.ceil(Math.hypot(x - cam.position.x, y - cam.position.z) / 0.1));
            let fade = steps === 1500;
            for (let i = 1; i < steps && !fade; i++)
                fade = !free(
                    cam.position.x + ((x - cam.position.x) * i) / steps,
                    cam.position.z + ((y - cam.position.z) * i) / steps,
                );
            if (fade || matchMedia('(prefers-reduced-motion: reduce)').matches) {
                cam.position.set(x, settings.current.eye, y);
                if (fade && !matchMedia('(prefers-reduced-motion: reduce)').matches)
                    canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420 });
            }
            from.copy(cam.position);
            goal.set(x, settings.current.eye, y);
            const instant = fade || matchMedia('(prefers-reduced-motion: reduce)').matches;
            progress = instant ? 1 : 0;
            turnTo = undefined;
            if (instant) {
                yaw = angle ?? yaw;
                pitch = look ?? pitch;
            } else if (angle !== undefined)
                turnTo = {
                    yaw,
                    pitch,
                    dy: Math.atan2(Math.sin(angle - yaw), Math.cos(angle - yaw)),
                    dp: (look ?? pitch) - pitch,
                };
        };
        canvas.onclick = (e) => {
            if (control.enabled || pressed.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 5) return;
            const rect = canvas.getBoundingClientRect();
            pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
            ray.setFromCamera(pointer, cam);
            const hits = ray.intersectObjects(scene.children, true);
            const hit = hits.find((h) => {
                let o: T.Object3D | null = h.object;
                while (o) {
                    if (!o.visible) return false;
                    o = o.parent;
                }
                return true;
            });
            if (!hit) return;
            const door = doors.get(hit.object.userData.door as string);
            if (door) {
                door.open = !door.open;
                door.set(door.open ? (Math.abs(door.angle) < 45 ? 90 : door.angle) : 0);
                lighting = '';
                return;
            }
            if (Math.abs(hit.point.y) < 0.06) jump.current(hit.point.x, hit.point.z);
        };
        const keys = new Set<string>(),
            goal = new T.Vector3(),
            from = new T.Vector3();
        const down = (e: KeyboardEvent) => {
                if (!(e.target instanceof HTMLInputElement)) {
                    keys.add(e.code);
                    if (/^(Key[WASD]|Arrow)/.test(e.code)) play(false);
                }
            },
            up = (e: KeyboardEvent) => keys.delete(e.code),
            blur = () => keys.clear();
        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        window.addEventListener('blur', blur);
        canvas.onpointerdown = (e) => {
            play(false);
            pressed = new T.Vector2(e.clientX, e.clientY);
            turnTo = undefined;
            drag = true;
            canvas.setPointerCapture(e.pointerId);
        };
        canvas.onlostpointercapture = () => {
            drag = false;
        };
        canvas.onpointermove = (e) => {
            if (drag && !control.enabled) {
                yaw -= e.movementX * 0.005;
                pitch = T.MathUtils.clamp(pitch - e.movementY * 0.005, -1.4, 1.4);
            }
        };
        let disposed = false;
        const render = () => {
            if (composer && profile === 'High') composer.render();
            else renderer.render(scene, cam);
        };
        if (!readonly)
            capture.current = async (size) => {
                await ready;
                const deadline = performance.now() + 3500;
                while (
                    !disposed &&
                    (progress < 1 || velocity.lengthSq() > 0.0001 || (control.enabled && control.update())) &&
                    performance.now() < deadline
                )
                    await new Promise(requestAnimationFrame);
                if (disposed || renderer.getContext().isContextLost()) throw Error('WebGL');
                const w = el.clientWidth,
                    h = el.clientHeight,
                    ratio = renderer.getPixelRatio(),
                    factor = size / Math.max(w, h);
                const width = Math.round(w * factor),
                    height = Math.round(h * factor);
                const previousEnvironment = scene.environment,
                    previousShadows = renderer.shadowMap.enabled;
                try {
                    // Adaptive preview quality depends on frame timing. Always capture Auto at full lighting.
                    if (profile === 'Auto') {
                        scene.environment = env.texture;
                        renderer.shadowMap.enabled = true;
                    }
                    renderer.shadowMap.needsUpdate = true;
                    renderer.setPixelRatio(1);
                    renderer.setSize(width, height, false);
                    composer?.setPixelRatio(1);
                    composer?.setSize(width, height);
                    render();
                    if (renderer.getContext().isContextLost() || canvas.width !== width || canvas.height !== height)
                        throw Error('WebGL');
                    return new Promise<Blob>((resolve, reject) =>
                        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('PNG'))), 'image/png'),
                    );
                } finally {
                    scene.environment = previousEnvironment;
                    renderer.shadowMap.enabled = previousShadows;
                    renderer.shadowMap.needsUpdate = true;
                    resolution(ratio);
                    render();
                }
            };
        renderer.setAnimationLoop((now) => {
            const dt = Math.max(0, Math.min(0.045, (now - last) / 1000));
            last = now;
            const a = settings.current,
                orbit = ['3D', 'Exterior'].includes(a.mode);
            if (profile !== a.quality) {
                profile = a.quality;
                average = 16;
                ticks = 0;
                if (profile === 'High' && !composer) {
                    composer = new EffectComposer(renderer);
                    ao = new SSAOPass(scene, cam, el.clientWidth, el.clientHeight, 12);
                    ao.kernelRadius = 0.35;
                    ao.minDistance = 0.002;
                    ao.maxDistance = 0.16;
                    output = new OutputPass();
                    composer.addPass(ao);
                    composer.addPass(output);
                }
                scene.environment = profile === 'Low' ? null : env.texture;
                renderer.shadowMap.enabled = profile !== 'Low';
                resolution(profile === 'Low' ? 0.75 : Math.min(devicePixelRatio, profile === 'High' ? 2 : 1.4));
                lighting = '';
            }
            average = average * 0.93 + dt * 70;
            if (++ticks % 12 === 0 && profile === 'Auto' && average > 22) {
                const ratio = renderer.getPixelRatio();
                if (ratio > 0.56) resolution(Math.max(0.55, ratio * 0.74));
                else if (average > 32 && scene.environment) {
                    scene.environment = null;
                    renderer.shadowMap.enabled = false;
                    lighting = '';
                }
            }
            control.enabled = orbit;
            const k = a.mode + a.room + '-' + a.reset;
            if (key !== k) {
                turnTo = undefined;
                from.copy(cam.position);
                progress = key ? 0 : 1;
                key = k;
                control.target.set(cx, 0.6, cz);
                if (orbit) {
                    const f = s * Math.max(0.83, 0.91 / cam.aspect);
                    goal.set(cx + f * 0.56, a.mode === '3D' ? f * 1.07 : f * 0.29 + 1, cz + f * 1.03);
                } else {
                    const r = rs[a.room],
                        c = r?.center ?? { x: cx, y: cz };
                    let pt = c;
                    for (let j = 0; j < 600 && (!free(pt.x, pt.y) || (r && !inside(pt, r.points))); j++) {
                        const angle = j * 2.4,
                            l = (Math.sqrt(j) * s) / 30;
                        pt = { x: c.x + Math.cos(angle) * l, y: c.y + Math.sin(angle) * l };
                    }
                    goal.set(pt.x, Math.min(a.eye, p.height - 0.12), pt.y);
                    yaw = a.mode === 'Interior' ? Math.PI * 0.82 : 0.22;
                    pitch = -0.16;
                    const first = views[start];
                    if (first && !restore.current && progress === 1 && !free(first.x, first.y)) warn(true);
                    if (first && !restore.current && progress === 1 && free(first.x, first.y)) {
                        goal.set(first.x, goal.y, first.y);
                        yaw = first.yaw;
                        pitch = first.pitch;
                    }
                    if (restore.current) {
                        const saved = position.current;
                        goal.set(saved.x, goal.y, saved.y);
                        yaw = saved.yaw;
                        pitch = saved.pitch;
                        restore.current = false;
                    }
                }
                cam.position.copy(goal);
                if (orbit) control.update();
            }
            if (progress < 1) {
                progress = Math.min(1, progress + dt * 2);
                const eased = 1 - (1 - progress) ** 3;
                cam.position.lerpVectors(from, goal, eased);
                if (turnTo) {
                    yaw = turnTo.yaw + eased * turnTo.dy;
                    pitch = turnTo.pitch + eased * turnTo.dp;
                }
            }
            if (orbit) control.update();
            else {
                cam.rotation.set(pitch, yaw, 0, 'YXZ');
                if (a.mode === 'Walk' && progress >= 1) {
                    const j = joystick.current;
                    const x =
                            Number(keys.has('KeyD') || keys.has('ArrowRight')) -
                            Number(keys.has('KeyA') || keys.has('ArrowLeft')) +
                            j.x,
                        z =
                            Number(keys.has('KeyS') || keys.has('ArrowDown')) -
                            Number(keys.has('KeyW') || keys.has('ArrowUp')) +
                            j.y;
                    const speed = a.speed / Math.max(1, Math.hypot(x, z));
                    velocity.lerp(
                        targetVelocity.set(
                            (Math.cos(yaw) * x + Math.sin(yaw) * z) * speed,
                            (Math.cos(yaw) * z - Math.sin(yaw) * x) * speed,
                        ),
                        1 - Math.exp(-dt * 13),
                    );
                    const v = cam.position,
                        nx = v.x + velocity.x * dt,
                        nz = v.z + velocity.y * dt;
                    if (nx !== v.x && free(nx, v.z)) v.x = nx;
                    if (nz !== v.z && free(v.x, nz)) v.z = nz;
                }
                if (progress >= 1) cam.position.y = Math.min(a.eye, p.height - 0.12);
                position.current = { x: cam.position.x, y: cam.position.z, yaw, pitch };
                const ctx = map.current?.getContext('2d');
                if (ctx) {
                    const scale = 140 / Math.max(b.w, b.h);
                    ctx.setTransform(1, 0, 0, 1, 0, 0);
                    ctx.clearRect(0, 0, 160, 160);
                    ctx.translate(80 - cx * scale, 80 - cz * scale);
                    ctx.scale(scale, scale);
                    ctx.strokeStyle = '#314842';
                    for (const w of p.walls) {
                        ctx.lineWidth = Math.max(0.08, w.width);
                        ctx.beginPath();
                        ctx.moveTo(w.a.x, w.a.y);
                        ctx.lineTo(w.b.x, w.b.y);
                        ctx.stroke();
                    }
                    ctx.translate(cam.position.x, cam.position.z);
                    ctx.rotate(-yaw);
                    ctx.fillStyle = '#12977d';
                    ctx.beginPath();
                    ctx.moveTo(0, -9 / scale);
                    ctx.lineTo(6 / scale, 6 / scale);
                    ctx.lineTo(-6 / scale, 6 / scale);
                    ctx.fill();
                }
            }
            for (const wall of walls.children) {
                const { mid, axis } = wall.userData as {
                    mid: { x: number; y: number };
                    axis: { x: number; y: number };
                };
                const cameraSide = (cam.position.x - mid.x) * axis.y - (cam.position.z - mid.y) * axis.x;
                const targetSide = (control.target.x - mid.x) * axis.y - (control.target.z - mid.y) * axis.x;
                const hide = a.mode === '3D' && a.cut && cameraSide * targetSide < 0;
                if (wall.visible === hide) {
                    wall.visible = !hide;
                    lighting = '';
                }
            }
            roof.visible = a.mode !== '3D';
            outside.visible = roof.visible;
            items.visible = a.objects;
            const day = a.time / 100;
            const angle = (a.direction * Math.PI) / 180;
            sun.position.set(cx + s * Math.cos(angle) * 1.3, day * s * 1.8 + s * 0.1, cz + s * Math.sin(angle) * 1.3);
            indoor.visible = a.power;
            indoor.children.forEach((o) => {
                (o as T.PointLight).intensity = 1.4 + (1 - day) * 5;
            });
            sun.color.setRGB(1, 0.76 + day * 0.18, 0.55 + day * 0.31);
            sun.intensity = day * 1.65;
            sky.intensity = 0.63 + day * 1.15;
            sky.color.setHSL(0.08, 0.57, 0.72 + day * 0.26);
            bg.set(orbit && !roof.visible ? '#eef0eb' : '#b8d7e9');
            if (roof.visible) bg.lerp(twilight, (1 - day) ** 2);
            const lightingKey = [a.mode, day, a.cut, a.objects, a.direction].join('/');
            if (lightingKey !== lighting) {
                renderer.shadowMap.needsUpdate = true;
                lighting = lightingKey;
            }
            render();
        });
        return () => {
            disposed = true;
            capture.current = null;
            renderer.setAnimationLoop(null);
            obs.disconnect();
            control.dispose();
            ao?.dispose();
            output?.dispose();
            composer?.dispose();
            env.dispose();
            dispose();
            renderer.dispose();
            canvas.remove();
            window.removeEventListener('keydown', down);
            window.removeEventListener('keyup', up);
            window.removeEventListener('blur', blur);
        };
    }, [p]);
    return (
        <>
            <div className="drawing" ref={host}>
                {failed && t('WebGL unavailable. Return to Plan.', 'WebGL není dostupné. Vraťte se na plán.')}
            </div>
            {!!views.length && ['Interior', 'Walk'].includes(mode) && (
                <div className="playback strip">
                    <button title={t('Restart', 'Od začátku')} onClick={() => go(start)}>
                        ↺
                    </button>
                    <button title={t('Previous', 'Předchozí')} onClick={() => go(index - 1)}>
                        ‹
                    </button>
                    <span>
                        {obstructed ? t('View blocked', 'Pohled blokován') : title(Math.min(index, views.length - 1))}
                    </span>
                    <button title={t('Next view', 'Další pohled')} onClick={() => go(index + 1)}>
                        ›
                    </button>
                    <button
                        onClick={() => {
                            if (!playing) go(index >= views.length - 1 ? start : index);
                            play(!playing);
                        }}
                    >
                        {playing ? t('Pause', 'Pozastavit') : t('Play', 'Přehrát')}
                    </button>
                </div>
            )}
            <div className="tour strip">
                <button title={t('Graphics and movement', 'Grafika a pohyb')} onClick={() => settingsOpen(!options)}>
                    <SlidersHorizontal />
                </button>
                {options && (
                    <div className="prefs">
                        <label>
                            {t('Quality', 'Kvalita')}
                            <select value={quality} onChange={(e) => graphics(e.target.value)}>
                                {['Auto', 'Low', 'Medium', 'High'].map((v, i) => (
                                    <option key={v} value={v}>
                                        {t(v, ['Auto', 'Nízká', 'Střední', 'Vysoká'][i])}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            {t('Sun direction', 'Slunce')}
                            <input
                                type="range"
                                min="0"
                                max="360"
                                value={direction}
                                onChange={(e) => turn(+e.target.value)}
                            />
                        </label>
                        <label>
                            {t('Lights', 'Světla')}
                            <input type="checkbox" checked={power} onChange={() => lamps(!power)} />
                        </label>
                        <label>
                            {t('Eye level', 'Výška očí')}
                            <input
                                type="range"
                                min=".8"
                                max="2.1"
                                step=".01"
                                value={eye}
                                onChange={(e) => height(+e.target.value)}
                            />
                            {eye.toFixed(2)}m
                        </label>
                        <label>
                            {t('Speed', 'Rychlost')}
                            <input
                                type="range"
                                min=".5"
                                max="5"
                                step=".1"
                                value={speed}
                                onChange={(e) => pace(+e.target.value)}
                            />
                        </label>
                        {['Walk', 'Interior'].includes(mode) && (
                            <>
                                {!readonly && (
                                    <button
                                        disabled={(p.views?.length ?? 0) >= 30}
                                        onClick={() =>
                                            usePlan.getState().edit((d) => {
                                                restore.current = true;
                                                (d.views ??= []).push({ ...position.current, id: id() });
                                            })
                                        }
                                    >
                                        {t('Save viewpoint', 'Uložit pohled')}
                                    </button>
                                )}
                                {!!views.length && (
                                    <>
                                        <label>
                                            {t('Start in', 'Začít v')}
                                            <select
                                                disabled={readonly}
                                                value={p.tourMode ?? 'Interior'}
                                                onChange={(e) =>
                                                    modify((d) => (d.tourMode = e.target.value as 'Walk' | 'Interior'))
                                                }
                                            >
                                                <option value="Interior">{t('Interior', 'Interiér')}</option>
                                                <option value="Walk">{t('Walk', 'Procházka')}</option>
                                            </select>
                                        </label>
                                        {views.map((q, i) => (
                                            <section className="view-edit" key={q.id}>
                                                <button onClick={() => go(i)}>
                                                    {start === i ? '★ ' : ''}
                                                    {title(i)}
                                                </button>
                                                {!readonly && (
                                                    <div>
                                                        {[
                                                            [
                                                                t('Rename', 'Přejmenovat'),
                                                                () => {
                                                                    const name = prompt(
                                                                        t('View name', 'Název pohledu'),
                                                                        title(i),
                                                                    )?.trim();
                                                                    if (name)
                                                                        modify(
                                                                            (d) =>
                                                                                (d.views![i].name = name.slice(0, 80)),
                                                                        );
                                                                },
                                                            ],
                                                            [
                                                                t('Update', 'Aktualizovat'),
                                                                () =>
                                                                    modify((d) =>
                                                                        Object.assign(d.views![i], position.current),
                                                                    ),
                                                            ],
                                                            [
                                                                t('Start here', 'Začít zde'),
                                                                () => modify((d) => (d.tourStart = q.id)),
                                                            ],
                                                            [
                                                                t('Move up', 'Výše'),
                                                                () => {
                                                                    if (i > 0)
                                                                        modify((d) =>
                                                                            d.views!.splice(
                                                                                i - 1,
                                                                                0,
                                                                                ...d.views!.splice(i, 1),
                                                                            ),
                                                                        );
                                                                },
                                                            ],
                                                            [
                                                                t('Delete', 'Smazat'),
                                                                () =>
                                                                    modify((d) => {
                                                                        d.views!.splice(i, 1);
                                                                        if (d.tourStart === q.id) delete d.tourStart;
                                                                    }),
                                                            ],
                                                        ].map(([label, action]) => (
                                                            <button key={String(label)} onClick={action as () => void}>
                                                                {String(label)}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </section>
                                        ))}
                                    </>
                                )}
                            </>
                        )}
                    </div>
                )}
            </div>
            {['Walk', 'Interior'].includes(mode) && (
                <canvas
                    ref={map}
                    className="map strip"
                    width={160}
                    height={160}
                    onClick={(e) => {
                        play(false);
                        const rect = e.currentTarget.getBoundingClientRect(),
                            b = bounds(p),
                            s = Math.max(b.w, b.h) / 140;
                        jump.current(
                            b.x + b.w / 2 + (((e.clientX - rect.left) * 160) / rect.width - 80) * s,
                            b.y + b.h / 2 + (((e.clientY - rect.top) * 160) / rect.height - 80) * s,
                        );
                    }}
                />
            )}
            <div className="light strip">
                {mode === '3D' && (
                    <button onClick={() => toggle(!cut)}>
                        {cut ? t('Full walls', 'Celé stěny') : t('Cutaway', 'Řez')}
                    </button>
                )}
                {['Walk', 'Interior'].includes(mode) && (
                    <select
                        value={room}
                        onChange={(e) => {
                            play(false);
                            setRoom(+e.target.value);
                        }}
                    >
                        {rooms(p.walls).map((r, i) => (
                            <option key={r.id} value={i}>
                                {p.rooms[r.id]?.name || t('Room ', 'Místnost ') + (i + 1)}
                            </option>
                        ))}
                    </select>
                )}
                ☾{' '}
                <input
                    type="range"
                    aria-label={t('Daylight', 'Denní světlo')}
                    value={time}
                    onChange={(e) => light(+e.target.value)}
                />{' '}
                ☀
            </div>
            {mode === 'Walk' && (
                <button
                    className="joystick"
                    onPointerDown={(e) => {
                        play(false);
                        e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            const b = e.currentTarget.getBoundingClientRect();
                            joystick.current = { x: (e.clientX - b.left - 42) / 42, y: (e.clientY - b.top - 42) / 42 };
                        }
                    }}
                    onLostPointerCapture={() => (joystick.current = { x: 0, y: 0 })}
                >
                    WASD
                </button>
            )}
        </>
    );
}
