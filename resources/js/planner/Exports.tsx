import { useEffect, useRef, useState } from 'react';
import { Download, Printer, Image as ImageIcon } from 'lucide-react';
import type { Translate } from './Drawing';
import type { Plan } from './model';
import { type Options, layout, scales, sheet } from './print';

function download(data: Blob, name: string) {
    const url = URL.createObjectURL(data),
        a = document.createElement('a');
    a.href = url;
    a.download = name.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export default function Exports({
    plan,
    mode,
    t,
    cs,
    capture,
    objects,
    dims,
    calibrate,
}: {
    plan: Plan;
    mode: string;
    t: Translate;
    cs: boolean;
    capture: React.RefObject<((size: number) => Promise<Blob>) | null>;
    objects: boolean;
    dims: boolean;
    calibrate: () => void;
}) {
    const [pdf, choose] = useState(mode === 'Plan'),
        [size, resize] = useState(2048),
        [busy, wait] = useState(false),
        [error, fail] = useState(''),
        [data, setData] = useState<Blob>();
    const canvas = useRef<HTMLCanvasElement>(null);
    const prefs = localStorage.getItem('planner-print')?.split(',') ?? [];
    const [options, set] = useState<Options>({
        paper: prefs[0] === 'A3' ? 'A3' : 'A4',
        orientation: ['portrait', 'landscape'].includes(prefs[1]) ? prefs[1] : 'auto',
        scale: plan.estimated ? 0 : -1,
        dimensions: dims ? (plan.centerlines ? 'axis' : 'clear') : 'none',
        objects,
        labels: prefs[2] !== 'false',
        color: prefs[3] === 'true',
    });
    const spec = layout(plan, options);
    useEffect(() => {
        try {
            localStorage.setItem(
                'planner-print',
                [options.paper, options.orientation, options.labels, options.color].join(','),
            );
        } catch {
            /* Preferences are optional. */
        }
    }, [options]);
    useEffect(() => {
        let alive = true;
        setData(undefined);
        fail('');
        if (!pdf || !spec.valid || !spec.shapes.length) return;
        async function render() {
            const [bytes, lib] = await Promise.all([sheet(plan, options, cs), import('pdfjs-dist')]);
            if (!alive) return;
            lib.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
            const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
            const task = lib.getDocument({ data: bytes });
            try {
                const doc = await task.promise,
                    page = await doc.getPage(1),
                    tmp = document.createElement('canvas'),
                    viewport = page.getViewport({ scale: 1.55 });
                tmp.width = viewport.width;
                tmp.height = viewport.height;
                await page.render({ canvas: tmp, viewport }).promise;
                if (alive && canvas.current) {
                    canvas.current.width = tmp.width;
                    canvas.current.height = tmp.height;
                    canvas.current.getContext('2d')!.drawImage(tmp, 0, 0);
                    setData(blob);
                }
            } finally {
                await task.destroy();
            }
        }
        void render().catch((e) => {
            if (alive && e instanceof Error && e.message === 'crowded') {
                fail(
                    t(
                        'Labels overlap. Choose A3 or hide dimensions.',
                        'Popisky se překrývají. Zvolte A3 nebo skryjte kóty.',
                    ),
                );
                return;
            }
            if (alive) fail(t('Unable to prepare PDF.', 'PDF nelze připravit.'));
        });
        return () => {
            alive = false;
        };
    }, [pdf, plan, options, cs]);
    async function png() {
        wait(true);
        fail('');
        try {
            if (!capture.current) throw Error();
            download(await capture.current(size), plan.name + '-' + mode + '.png');
        } catch {
            fail(
                size === 2048
                    ? t('Image too large for this device. Try 1280 px.', 'Obrázek je příliš velký. Zkuste 1280 px.')
                    : t('Image unavailable. Check WebGL.', 'Obrázek není dostupný. Zkontrolujte WebGL.'),
            );
        } finally {
            wait(false);
        }
    }
    return (
        <>
            <h2>{t('Export', 'Exportovat')}</h2>
            <div className="row exportFormats">
                <button className={pdf ? 'active' : ''} onClick={() => choose(true)}>
                    <Printer /> {t('Floor plan', 'Půdorys')} · PDF
                </button>
                <button
                    disabled={mode === 'Plan'}
                    className={!pdf ? 'active' : ''}
                    onClick={() => {
                        choose(false);
                        fail('');
                    }}
                >
                    <ImageIcon />
                    3D · PNG
                </button>
                <button
                    onClick={() =>
                        download(new Blob([JSON.stringify(plan)], { type: 'application/json' }), plan.name + '.json')
                    }
                >
                    {t('Download project data', 'Stáhnout data projektu')}
                </button>
            </div>
            {pdf ? (
                <div className="printLayout">
                    <div className="pagePreview">
                        {!spec.shapes.length ? (
                            <p>{t('Draw a plan first.', 'Nejprve nakreslete plán.')}</p>
                        ) : !spec.valid ? (
                            <p>
                                {t(
                                    'Plan exceeds the sheet. Choose a larger sheet or use',
                                    'Půdorys přesahuje stránku. Zvolte větší papír nebo použijte',
                                )}{' '}
                                {spec.best ? '1:' + spec.best : t('Fit', 'Přizpůsobit')}
                            </p>
                        ) : !data && !error ? (
                            '…'
                        ) : null}
                        <canvas hidden={!data} ref={canvas} aria-label={t('Print preview', 'Náhled tisku')} />
                    </div>
                    <div className="versionsActions">
                        <label>
                            {t('Paper', 'Papír')}
                            <select value={options.paper} onChange={(e) => set({ ...options, paper: e.target.value })}>
                                <option>A4</option>
                                <option>A3</option>
                            </select>
                        </label>
                        <label>
                            {t('Orientation', 'Orientace')}
                            <select
                                value={options.orientation}
                                onChange={(e) => set({ ...options, orientation: e.target.value })}
                            >
                                <option value="auto">{t('Automatic', 'Automaticky')}</option>
                                <option value="portrait">{t('Portrait', 'Na výšku')}</option>
                                <option value="landscape">{t('Landscape', 'Na šířku')}</option>
                            </select>
                        </label>
                        <label>
                            {t('Scale', 'Měřítko')}
                            <select
                                disabled={plan.estimated}
                                value={options.scale}
                                onChange={(e) => set({ ...options, scale: +e.target.value })}
                            >
                                <option value="-1">
                                    {t('Automatic', 'Automaticky')} ·{' '}
                                    {spec.best ? '1:' + spec.best : t('Fit', 'Přizpůsobit')}
                                </option>
                                <option value="0">{t('Fit · Unscaled', 'Přizpůsobit · Bez měřítka')}</option>
                                {scales.map((v) => (
                                    <option key={v} value={v}>
                                        1:{v}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            {t('Dimensions', 'Kóty')}
                            <select
                                value={options.dimensions}
                                onChange={(e) => set({ ...options, dimensions: e.target.value })}
                            >
                                <option value="clear">{t('Interior', 'Vnitřní')}</option>
                                <option value="axis">{t('Centerline', 'Osy')}</option>
                                <option value="none">{t('Hidden', 'Skryté')}</option>
                            </select>
                        </label>
                        {(['objects', 'labels', 'color'] as const).map((key) => (
                            <label key={key}>
                                <input
                                    type="checkbox"
                                    checked={options[key]}
                                    onChange={() => set({ ...options, [key]: !options[key] })}
                                />{' '}
                                {key === 'objects'
                                    ? t('Furniture', 'Nábytek')
                                    : key === 'labels'
                                      ? t('Room labels and areas', 'Názvy a plochy místností')
                                      : t('Color', 'Barevně')}
                            </label>
                        ))}
                        {plan.estimated ? (
                            <>
                                <p>{t('Estimated dimensions. Preview only.', 'Odhadované rozměry. Pouze náhled.')}</p>
                                <button onClick={calibrate}>{t('Calibrate', 'Kalibrovat')}</button>
                            </>
                        ) : (
                            <small>
                                {spec.scale
                                    ? t('Print at actual size (100%)', 'Tisk ve skutečné velikosti (100 %)')
                                    : t('Unscaled preview', 'Náhled bez měřítka')}
                            </small>
                        )}
                        <button
                            className="primary"
                            disabled={!data || !spec.valid}
                            onClick={() => data && download(data, plan.name + '.pdf')}
                        >
                            <Download />
                            {t('Download PDF', 'Stáhnout PDF')}
                        </button>
                        {mode === 'Plan' && (
                            <small>
                                {t('Switch to a 3D view to export a PNG.', 'Pro export PNG přepněte na 3D pohled.')}
                            </small>
                        )}
                    </div>
                </div>
            ) : (
                <>
                    <p>
                        {t(
                            'Current view without editor controls. The longest edge will be',
                            'Aktuální záběr bez ovládacích prvků. Delší strana bude',
                        )}
                    </p>
                    <div className="row">
                        {[1280, 2048].map((n) => (
                            <button key={n} className={size === n ? 'active' : ''} onClick={() => resize(n)}>
                                {n} px
                            </button>
                        ))}
                    </div>
                    <button className="primary" disabled={busy} onClick={() => void png()}>
                        <Download />
                        {busy ? '…' : t('Download PNG', 'Stáhnout PNG')}
                    </button>
                </>
            )}
            {error && <p role="alert">{error}</p>}
        </>
    );
}
