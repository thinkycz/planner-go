import { useEffect, useRef, useState } from 'react';
import { split } from './precision';
import { api } from './library';
import { usePlan, dist, project, fits } from './model';
import type { Translate } from './Drawing';

type Job = {
    id: string;
    purpose: string;
    stage: string;
    created: string;
    expires?: string;
    status: string;
    reason: string;
    rooms: number;
    area: number;
    issues: number;
};
const labels: Record<string, [string, string]> = {
    queued: ['Queued', 'Ve frontě'],
    recognition: ['Recognizing architecture', 'Rozpoznávání dispozice'],
    furnishing: ['Planning furnishings', 'Návrh vybavení'],
    render: ['Rendering preview', 'Vytváření náhledu'],
    ready: ['Ready for review', 'Připraveno ke kontrole'],
    accepted: ['Accepted', 'Přijato'],
    rejected: ['Rejected · refunded', 'Odmítnuto · kredit vrácen'],
    expired: ['Expired · refunded', 'Vypršelo · kredit vrácen'],
    failed: ['Failed · refunded', 'Chyba · kredit vrácen'],
};
export function Imports({
    t,
    initial,
    open,
    close,
    refresh,
}: {
    t: Translate;
    initial: string;
    open: (id: string) => void;
    close: () => void;
    refresh: () => void;
}) {
    const [jobs, set] = useState<Job[]>([]),
        [key, choose] = useState(initial),
        [error, fail] = useState(false),
        [busy, wait] = useState(false),
        [now, tick] = useState(Date.now);
    const job = jobs.find((j) => j.id === key);
    useEffect(() => {
        let active = true,
            timer: number;
        async function load() {
            try {
                const rows = await api<Job[]>('/generations');
                if (active) {
                    set(rows);
                    timer = window.setTimeout(load, rows.some((j) => j.status === 'pending') ? 2500 : 15000);
                }
            } catch {
                if (active) {
                    fail(true);
                    timer = window.setTimeout(load, 5000);
                }
            }
        }
        void load();
        const clock = setInterval(() => tick(Date.now()), 1000);
        return () => {
            active = false;
            clearTimeout(timer);
            clearInterval(clock);
        };
    }, []);
    const label = (j: Job) => t(...(labels[j.status === 'pending' ? j.stage : j.status] ?? labels.queued));
    async function decide(action: string) {
        wait(true);
        fail(false);
        try {
            await api('/generations/' + key + '/' + action, 'POST', {});
            refresh();
            if (action === 'accept') open(key);
            else close();
        } catch {
            fail(true);
        } finally {
            wait(false);
        }
    }
    return (
        <>
            <h2>{t('AI imports', 'AI importy')}</h2>
            {error && (
                <p role="alert">
                    {t(
                        'Could not update import. Check its current status before retrying.',
                        'Import nelze aktualizovat. Zkontrolujte stav a zkuste to znovu.',
                    )}
                </p>
            )}
            {!job ? (
                <>
                    {!jobs.length && <p>{t('No imports yet', 'Zatím žádné importy')}</p>}
                    {jobs.map((j) => (
                        <button className="importRow" key={j.id} onClick={() => choose(j.id)}>
                            <strong>{j.purpose}</strong>
                            <span>{label(j)}</span>
                            <small>{new Date(j.created).toLocaleString()}</small>
                        </button>
                    ))}
                </>
            ) : (
                <>
                    <div className="importBar">
                        <button onClick={() => choose('')}>← {t('All imports', 'Všechny importy')}</button>
                        <strong>{job.purpose}</strong>
                        <span>{label(job)}</span>
                    </div>
                    {job.status === 'pending' && (
                        <p role="status">
                            {Math.max(0, Math.floor((now - Date.parse(job.created)) / 1000))} s ·{' '}
                            {t(
                                'You can close this window and return from My projects.',
                                'Okno můžete zavřít a vrátit se přes Moje projekty.',
                            )}
                        </p>
                    )}
                    {job.status === 'failed' && (
                        <p>
                            {job.reason === 'geometry'
                                ? t(
                                      'No usable enclosed floor. Try a tighter crop of one complete floor.',
                                      'Chybí uzavřený půdorys. Vyberte jedno celé podlaží.',
                                  )
                                : job.reason === 'timeout'
                                  ? t('Processing timed out.', 'Čas na zpracování vypršel.')
                                  : t(
                                        'Recognition unavailable. Please try later.',
                                        'Rozpoznávání není dostupné. Zkuste to později.',
                                    )}
                        </p>
                    )}
                    {job.status === 'accepted' && (
                        <button onClick={() => open(key)}>{t('Open project', 'Otevřít projekt')}</button>
                    )}
                    {job.status === 'ready' && <Comparison key={key} {...{ job, t, decide, close, busy, now }} />}
                </>
            )}
        </>
    );
}
function Comparison({
    job,
    t,
    now,
    decide,
    busy,
    close,
}: {
    job: Job;
    t: Translate;
    now: number;
    decide: (a: string) => Promise<void>;
    busy: boolean;
    close: () => void;
}) {
    const [zoom, scale] = useState(1),
        [opacity, fade] = useState(0.85),
        [overlay, toggle] = useState(false),
        [hide, set] = useState<string[]>([]),
        [loaded, mark] = useState<string[]>([]),
        [failed, error] = useState(false);
    const panes = useRef<(HTMLDivElement | null)[]>([]);
    const drag = useRef<number[]>([]);
    const layers = ['walls', 'openings', 'furniture', 'issues'];
    const minutes = Math.max(0, Math.ceil((Date.parse(job.expires!) - now) / 60000));
    const url = '/generations/' + job.id + '/preview/';
    return (
        <>
            <div className="importBar">
                <strong>
                    {job.rooms} {t('rooms', 'místností')} · ≈ {job.area.toFixed(1)} m²
                </strong>
                <span>{t('Estimated scale', 'Odhad měřítka')}</span>
                <span>
                    {t('Review time left', 'Zbývá')} {Math.floor(minutes / 60)} h {minutes % 60} min
                </span>
            </div>
            <div className="importBar">
                <button aria-pressed={overlay} onClick={() => toggle(!overlay)}>
                    {overlay ? t('Side by side', 'Vedle sebe') : t('Overlay', 'Překrýt')}
                </button>
                {overlay && (
                    <input
                        aria-label={t('Opacity', 'Krytí')}
                        type="range"
                        min="0"
                        max="1"
                        step=".05"
                        value={opacity}
                        onChange={(e) => fade(+e.target.value)}
                    />
                )}
                <button onClick={() => scale(Math.max(1, zoom - 0.5))}>−</button>
                {zoom * 100}%<button onClick={() => scale(Math.min(6, zoom + 0.5))}>+</button>
                {layers.map((l, i) => (
                    <label key={l}>
                        <input
                            type="checkbox"
                            checked={!hide.includes(l)}
                            onChange={() => set(hide.includes(l) ? hide.filter((v) => v !== l) : [...hide, l])}
                        />
                        {t(
                            ['Walls', 'Openings', 'Furniture', 'Checks & repairs'][i],
                            ['Stěny', 'Otvory', 'Vybavení', 'Kontroly a opravy'][i],
                        )}
                        {i === 3 ? ' (' + job.issues + ')' : ''}
                    </label>
                ))}
            </div>
            <div className="comparePanes">
                {(overlay ? [1] : [0, 1]).map((i) => (
                    <div
                        key={i}
                        ref={(el) => {
                            panes.current[i] = el;
                        }}
                        onScroll={(e) => {
                            const other = panes.current[1 - i];
                            other?.scrollTo(e.currentTarget.scrollLeft, e.currentTarget.scrollTop);
                        }}
                        onPointerDown={(e) => {
                            const el = e.currentTarget;
                            el.setPointerCapture(e.pointerId);
                            drag.current = [e.clientX + el.scrollLeft, e.clientY + el.scrollTop];
                        }}
                        onPointerMove={(e) => {
                            const el = e.currentTarget;
                            if (el.hasPointerCapture(e.pointerId))
                                el.scrollTo(drag.current[0] - e.clientX, drag.current[1] - e.clientY);
                        }}
                    >
                        <div style={{ position: 'relative', width: zoom * 100 + '%' }}>
                            {['source', ...(i ? layers : [])].map((l, j) => (
                                <img
                                    key={l}
                                    alt={l}
                                    draggable={false}
                                    src={url + l}
                                    onLoad={() => mark((old) => (old.includes(l) ? old : [...old, l]))}
                                    onError={() => error(true)}
                                    style={{
                                        position: j ? 'absolute' : 'relative',
                                        inset: 0,
                                        width: '100%',
                                        height: j ? '100%' : 'auto',
                                        display: 'block',
                                        opacity: j
                                            ? hide.includes(l)
                                                ? 0
                                                : overlay
                                                  ? opacity
                                                  : 1
                                            : i && !overlay
                                              ? 0
                                              : 1,
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                ))}
            </div>
            {failed && (
                <p role="alert">
                    {t('Preview unavailable. Reopen this import.', 'Náhled není dostupný. Otevřete import znovu.')}
                </p>
            )}
            <div className="importBar">
                <button
                    disabled={busy || !minutes || failed || loaded.length < 5}
                    className="primary"
                    onClick={() => void decide('accept')}
                >
                    {t('Accept and edit · 1 credit', 'Přijmout a upravit · 1 kredit')}
                </button>
                <button disabled={busy || !minutes} onClick={() => void decide('reject')}>
                    {t('Reject and refund', 'Odmítnout a vrátit kredit')}
                </button>
                <button onClick={close}>{t('Review later', 'Zkontrolovat později')}</button>
            </div>
        </>
    );
}
const descriptions: Record<string, [string, string]> = {
    loose: ['Disconnected endpoint', 'Volný konec stěny'],
    snapped: ['Endpoints joined', 'Konce propojeny'],
    duplicate: ['Duplicate removed', 'Duplicita odstraněna'],
    adjusted: ['Opening repositioned', 'Otvor posunut'],
    omitted: ['Opening omitted', 'Otvor vynechán'],
    uncertain: ['Check against drawing', 'Porovnat s výkresem'],
    split: ['Intersection split', 'Rozdělený průsečík'],
    unfurnished: ['Furniture unavailable', 'Vybavení není dostupné'],
};
export function Corrections({
    t,
    focus,
    calibrate,
}: {
    t: Translate;
    focus: (key: string) => void;
    calibrate: () => void;
}) {
    const { plan: p, edit } = usePlan();
    return (
        <>
            <h2>{t('Import review', 'Kontrola importu')}</h2>
            {p.estimated && (
                <button className="primary" onClick={calibrate}>
                    {t('Calibrate scale', 'Kalibrovat měřítko')}
                </button>
            )}
            {p.reference && (
                <label>
                    {t('Original opacity', 'Krytí originálu')}
                    <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={p.reference.opacity}
                        onChange={(e) =>
                            edit((d) => {
                                d.reference!.opacity = +e.target.value;
                            })
                        }
                    />
                </label>
            )}
            {p.items.some((i) => i.suggested) && (
                <button onClick={() => edit((d) => (d.items = d.items.filter((i) => !i.suggested)))}>
                    {t('Remove AI furnishings', 'Odebrat vybavení AI')}
                </button>
            )}
            {!p.diagnostics?.length && <p>{t('No outstanding checks', 'Žádné zbývající kontroly')}</p>}
            {p.diagnostics?.map((q, i) => {
                const wall = p.walls.find((w) => w.id === q.id);
                const side = wall && dist(wall.a, q) < 0.001 ? 'a' : wall && dist(wall.b, q) < 0.001 ? 'b' : undefined;
                const host = q.target && p.walls.find((w) => w.id !== q.id && project(q.target!, w).d < 0.001);
                const canJoin =
                    side &&
                    wall &&
                    host &&
                    q.target &&
                    fits({ ...wall, [side]: q.target }, p.openings) &&
                    p.walls.every((w) => w === wall || Math.min(dist(w.a, q), dist(w.b, q)) > 0.001);
                function finish(repair = false) {
                    edit((d) => {
                        if (repair && side && q.target) {
                            const w = d.walls.find((w) => w.id === q.id)!;
                            if (!host || !canJoin) return;
                            const dest = d.walls.find((x) => x.id === host.id)!;
                            if (
                                Math.min(dist(dest.a, q.target), dist(dest.b, q.target)) > 0.001 &&
                                !split(d, dest, dist(dest.a, q.target))
                            )
                                return;
                            w[side] = { ...q.target };
                        }
                        d.diagnostics!.splice(i, 1);
                    });
                }
                return (
                    <div className="importBar" key={i}>
                        <button onClick={() => focus(q.id)}>
                            {q.id} · {t(...(descriptions[q.kind] ?? descriptions.uncertain))}
                        </button>
                        {canJoin && (
                            <button onClick={() => finish(true)}>{t('Join endpoint', 'Připojit konec')}</button>
                        )}
                        <button onClick={() => finish()}>{t('Confirm', 'Potvrdit')}</button>
                        <button onClick={() => finish()}>{t('Dismiss', 'Skrýt')}</button>
                    </div>
                );
            })}
        </>
    );
}
