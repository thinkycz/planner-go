import { useEffect, useState, useRef } from 'react';
import { blank, id, type Plan } from './model';
import { api } from './library';
import type { Translate } from './Drawing';
async function render(file: File, page: number, thumb = false) {
    const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d')!;
    if (file.type === 'application/pdf') {
        const pdf = await import('pdfjs-dist');
        pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        const task = pdf.getDocument({ data: await file.arrayBuffer() }),
            doc = await task.promise;
        try {
            const sheet = await doc.getPage(page),
                v = sheet.getViewport({ scale: 1 }),
                viewport = sheet.getViewport({ scale: (thumb ? 110 : 2000) / Math.max(v.width, v.height) });
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await sheet.render({ canvas, viewport }).promise;
            return { canvas, pages: doc.numPages };
        } finally {
            await task.destroy();
        }
    }
    const img = await createImageBitmap(file),
        s = Math.min(1, 2000 / Math.max(img.width, img.height));
    canvas.width = img.width * s;
    canvas.height = img.height * s;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    return { canvas, pages: 1 };
}
export default function Import({
    ai,
    t,
    create,
    generated,
}: {
    ai: boolean;
    t: Translate;
    create: (p: Plan) => void;
    generated: (key: string) => void;
}) {
    const [file, setFile] = useState<File>(),
        [page, setPage] = useState(1),
        [source, setSource] = useState<{ canvas: HTMLCanvasElement; pages: number } | undefined>(undefined),
        [crop, change] = useState([0, 0, 0, 0]),
        [preview, setPreview] = useState(''),
        [purpose, setPurpose] = useState(''),
        [furnish, suggest] = useState(false),
        [consent, agree] = useState(false),
        [error, report] = useState(false),
        [busy, wait] = useState(false);
    const [angle, turn] = useState(0),
        [zoom, magnify] = useState(1),
        [known, measure] = useState(''),
        [limit, limited] = useState(false),
        [pan, setPan] = useState(false);
    const canvas = useRef<HTMLCanvasElement>(null);
    const drag = useRef<{ x: number; y: number; side: string; v: number[]; left: number; top: number } | undefined>(
        undefined,
    );
    const alive = useRef(true),
        request = useRef('');
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);
    useEffect(() => {
        request.current = '';
        agree(false);
    }, [purpose, furnish, preview, known]);
    useEffect(() => {
        if (!file) {
            setSource(undefined);
            return;
        }
        let valid = true;
        limited(false);
        setSource(undefined);
        turn(0);
        change([0, 0, 0, 0]);
        measure('');
        magnify(1);
        report(false);
        void render(file, page)
            .then((data) => {
                if (valid) setSource(data);
            })
            .catch(() => {
                if (valid) report(true);
            });
        return () => {
            valid = false;
        };
    }, [file, page]);
    useEffect(() => {
        setPreview('');
        if (!source || !canvas.current) return;
        const c = canvas.current,
            s = source.canvas;
        c.width = angle % 180 ? s.height : s.width;
        c.height = angle % 180 ? s.width : s.height;
        const ctx = c.getContext('2d')!;
        ctx.translate(c.width / 2, c.height / 2);
        ctx.rotate((angle * Math.PI) / 180);
        ctx.drawImage(s, -s.width / 2, -s.height / 2);
        const out = document.createElement('canvas');
        out.width = Math.max(1, (c.width * (100 - crop[0] - crop[1])) / 100);
        out.height = Math.max(1, (c.height * (100 - crop[2] - crop[3])) / 100);
        out.getContext('2d')!.drawImage(c, (-c.width * crop[0]) / 100, (-c.height * crop[2]) / 100);
        setPreview(out.toDataURL('image/jpeg', 0.88));
    }, [source, crop, angle]);
    const width = Number(known.replace(',', '.'));
    async function run() {
        if (!preview || !canvas.current || !file) return;
        const c = canvas.current,
            p = blank(file.name.slice(0, 60));
        p.reference = {
            src: preview,
            width: width || 12,
            height: ((width || 12) * c.height * (100 - crop[2] - crop[3])) / (c.width * (100 - crop[0] - crop[1])),
            opacity: 0.6,
        };
        p.estimated = !width;
        if (!ai) {
            create(p);
            return;
        }
        const key = (request.current ||= id());
        wait(true);
        report(false);
        limited(false);
        try {
            await api('/generations', 'POST', { id: key, src: preview, purpose, furnish, consent, known: width });
            if (alive.current) generated(key);
        } catch (e) {
            limited(e instanceof Error && e.message === '429');
            report(true);
            wait(false);
        }
    }
    return (
        <fieldset disabled={busy} className="import">
            <h2>{ai ? t('Generate with AI', 'Generovat pomocí AI') : t('Trace a plan', 'Obkreslit plán')}</h2>
            <input
                type="file"
                accept="image/png,image/jpeg,application/pdf"
                onChange={(e) => {
                    setPage(1);
                    setFile(e.target.files?.[0]);
                }}
            />
            {source && file && (
                <>
                    {source.pages > 1 && (
                        <div className="pageStrip">
                            {Array.from({ length: source.pages }, (_, i) => (
                                <button
                                    key={i}
                                    className={page === i + 1 ? 'active' : ''}
                                    onClick={() => setPage(i + 1)}
                                >
                                    <Thumbnail file={file} page={i + 1} />
                                    {i + 1}
                                </button>
                            ))}
                        </div>
                    )}
                    <div className="importGrid">
                        <div>
                            <div className="importBar">
                                <button
                                    onClick={() => {
                                        turn((angle + 90) % 360);
                                        change([0, 0, 0, 0]);
                                        measure('');
                                    }}
                                >
                                    ↻ 90°
                                </button>
                                <button onClick={() => magnify(Math.max(1, zoom - 0.5))}>−</button>
                                {zoom * 100}%<button onClick={() => magnify(Math.min(5, zoom + 0.5))}>+</button>
                                <button aria-pressed={pan} onClick={() => setPan(!pan)}>
                                    {pan ? t('Crop', 'Výřez') : t('Pan', 'Posun')}
                                </button>
                                <button
                                    onClick={() => {
                                        change([0, 0, 0, 0]);
                                        magnify(1);
                                        measure('');
                                    }}
                                >
                                    {t('Reset', 'Obnovit')}
                                </button>
                            </div>
                            <div className="cropView">
                                <div style={{ position: 'relative', width: zoom * 100 + '%' }}>
                                    <canvas ref={canvas} style={{ width: '100%', display: 'block' }} />
                                    <div
                                        className="cropBox"
                                        style={{
                                            left: crop[0] + '%',
                                            right: crop[1] + '%',
                                            top: crop[2] + '%',
                                            bottom: crop[3] + '%',
                                            cursor: pan ? 'grab' : 'move',
                                        }}
                                        onPointerDown={(e) => {
                                            const box = e.currentTarget.parentElement!.parentElement!;
                                            drag.current = {
                                                x: e.clientX,
                                                y: e.clientY,
                                                side: (e.target as HTMLElement).dataset.side ?? '',
                                                v: crop,
                                                left: box.scrollLeft,
                                                top: box.scrollTop,
                                            };
                                            e.currentTarget.setPointerCapture(e.pointerId);
                                        }}
                                        onPointerUp={() => (drag.current = undefined)}
                                        onPointerCancel={() => (drag.current = undefined)}
                                        onPointerMove={(e) => {
                                            const d = drag.current,
                                                c = canvas.current;
                                            if (!d || !c) return;
                                            const x = e.clientX - d.x,
                                                y = e.clientY - d.y;
                                            if (pan) {
                                                c.parentElement!.parentElement!.scrollTo(d.left - x, d.top - y);
                                                return;
                                            }
                                            const a = d.v.slice(),
                                                delta = [(100 * x) / c.clientWidth, (100 * y) / c.clientHeight];
                                            for (let j = 0; j < 4; j++) {
                                                if (d.side.includes('lrtb'[j]))
                                                    a[j] = Math.max(
                                                        0,
                                                        Math.min(
                                                            95 - d.v[j ^ 1],
                                                            d.v[j] + delta[j >> 1] * (j % 2 ? -1 : 1),
                                                        ),
                                                    );
                                                else if (!d.side && j % 2 === 0) {
                                                    const step = Math.max(-d.v[j], Math.min(d.v[j + 1], delta[j >> 1]));
                                                    a[j] += step;
                                                    a[j + 1] -= step;
                                                }
                                            }
                                            change(a);
                                            measure('');
                                            agree(false);
                                        }}
                                    >
                                        {!pan &&
                                            ['lt', 'rt', 'lb', 'rb'].map((side) => (
                                                <span
                                                    key={side}
                                                    data-side={side}
                                                    style={{
                                                        left: side[0] === 'l' ? 0 : '100%',
                                                        top: side[1] === 't' ? 0 : '100%',
                                                    }}
                                                />
                                            ))}
                                    </div>
                                </div>
                            </div>
                            <small>
                                {t(
                                    'Drag a corner to crop. Drag inside to move the crop.',
                                    'Táhnutím rohu upravte výřez. Tažením uvnitř ho posuňte.',
                                )}
                            </small>
                        </div>
                        <div className="importFields">
                            <label>
                                {t('Crop width in meters (optional)', 'Šířka výřezu v metrech (volitelné)')}
                                <input inputMode="decimal" value={known} onChange={(e) => measure(e.target.value)} />
                            </label>
                            {ai && (
                                <>
                                    <select
                                        aria-label={t('Use', 'Využití')}
                                        defaultValue=""
                                        onChange={(e) => setPurpose(e.target.value)}
                                    >
                                        <option value="">{t('Custom', 'Vlastní')}</option>
                                        {['Apartment', 'House', 'Grocery store', 'Café', 'Office'].map((a, i) => (
                                            <option key={a}>
                                                {t(a, ['Byt', 'Dům', 'Prodejna potravin', 'Kavárna', 'Kancelář'][i])}
                                            </option>
                                        ))}
                                    </select>
                                    <input
                                        value={purpose}
                                        maxLength={100}
                                        placeholder={t('Intended use', 'Účel prostoru')}
                                        onChange={(e) => setPurpose(e.target.value)}
                                    />
                                    <label>
                                        <input
                                            type="checkbox"
                                            checked={furnish}
                                            onChange={(e) => suggest(e.target.checked)}
                                        />
                                        {t(' Suggest furnishings', ' Navrhnout vybavení')}
                                    </label>
                                    <small>
                                        {t(
                                            'Only this crop and your instructions will be sent. One credit is held for up to 24 hours after recognition.',
                                            'Odešleme pouze výřez a vaše pokyny. Kredit rezervujeme na 24 hodin po rozpoznání.',
                                        )}
                                    </small>
                                </>
                            )}
                            {preview && <img src={preview} alt={t('Selected crop', 'Vybraný výřez')} />}
                            {ai && (
                                <label>
                                    <input
                                        type="checkbox"
                                        disabled={!preview}
                                        checked={consent}
                                        onChange={(e) => agree(e.target.checked)}
                                    />
                                    {t(
                                        ' Send this crop and instructions to OpenAI',
                                        ' Odeslat výřez a pokyny do OpenAI',
                                    )}
                                </label>
                            )}
                            <button
                                className="primary"
                                disabled={
                                    !preview ||
                                    (!!known && !(width >= 0.1 && width <= 2000)) ||
                                    (ai && (!consent || !purpose.trim()))
                                }
                                onClick={() => void run()}
                            >
                                {busy
                                    ? '…'
                                    : ai
                                      ? t('Reserve 1 credit and generate', 'Rezervovat 1 kredit a generovat')
                                      : t('Start tracing', 'Začít obkreslovat')}
                            </button>
                        </div>
                    </div>
                </>
            )}
            {error && (
                <p role="alert">
                    {limit
                        ? t('Import limit reached. Up to 3 per 24 hours.', 'Limit je 3 importy za 24 hodin.')
                        : t(
                              'Check your document, connection and credit balance.',
                              'Zkontrolujte dokument, připojení a kredity.',
                          )}
                </p>
            )}
        </fieldset>
    );
}
function Thumbnail({ file, page }: { file: File; page: number }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const el = ref.current!;
        let active = true;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) {
                observer.disconnect();
                void render(file, page, true)
                    .then(({ canvas }) => {
                        if (!active) return;
                        el.width = canvas.width;
                        el.height = canvas.height;
                        el.getContext('2d')!.drawImage(canvas, 0, 0);
                    })
                    .catch(() => {});
            }
        });
        observer.observe(el);
        return () => {
            active = false;
            observer.disconnect();
        };
    }, [file, page]);
    return <canvas ref={ref} width={70} height={60} />;
}
