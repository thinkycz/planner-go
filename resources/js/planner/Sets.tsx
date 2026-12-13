import { useEffect, useState } from 'react';
import { get, set } from 'idb-keyval';
import { blank, bounds, furniture, id, type Item } from './model';
import { rotate } from './arrange';
import { api, summary } from './library';
import type { Translate } from './Drawing';

export type Kit = { id: string; name: string; items: Item[] };
const key = 'furniture-sets';
function starters(t: Translate) {
    const item = (kind: string, x: number, y: number, angle = 0) => ({ ...furniture(kind, { x, y }), angle });
    return [
        {
            name: t('Dining for four', 'Jídelna pro čtyři'),
            items: [
                item('Table', 0, 0),
                ...[-0.5, 0.5].flatMap((x) => [item('Chair', x, -0.85), item('Chair', x, 0.85, 180)]),
            ],
        },
        {
            name: t('Double bedroom', 'Ložnice'),
            items: [item('Bed', 0, 0), item('Nightstand', -1.3, -0.7), item('Nightstand', 1.3, -0.7)],
        },
        { name: t('Checkout station', 'Pokladní zóna'), items: [item('Checkout', 0, 0), item('OfficeChair', 0, 1.1)] },
        { name: t('Retail aisle', 'Prodejní ulička'), items: [item('Gondola', 0, -1.3), item('Gondola', 0, 1.3)] },
        {
            name: t('Work desk', 'Pracovní místo'),
            items: [item('Desk', 0, 0), item('OfficeChair', 0, 0.95), item('FilingCabinet', 1.4, 0)],
        },
    ].map((kit, i) => ({ ...kit, id: 'starter-' + i }));
}
export function Sets({
    t,
    cloud,
    selection,
    place,
    fail,
}: {
    t: Translate;
    cloud: boolean;
    selection: Item[];
    place: (items: Item[]) => void;
    fail: (e: unknown) => void;
}) {
    const [rows, list] = useState<Kit[]>(),
        [angle, turn] = useState(0),
        [busy, wait] = useState(false);
    useEffect(() => {
        void (cloud ? api<Kit[]>('/' + key) : get<Kit[]>(key)).then((r) => list(r ?? [])).catch(fail);
    }, [cloud]);
    async function change(kit: Kit, remove = false) {
        if (!rows || busy) return;
        if (remove && !confirm(t('Delete this set?', 'Smazat sestavu?'))) return;
        const name = remove ? kit.name : prompt(t('Set name', 'Název sestavy'), kit.name)?.trim().slice(0, 80);
        if (!name) return;
        const next = rows.filter((r) => r.id !== kit.id);
        if (!remove) next.unshift({ ...kit, name });
        wait(true);
        try {
            if (cloud)
                await api('/' + key + '/' + kit.id, remove ? 'DELETE' : 'PUT', remove ? undefined : { ...kit, name });
            else await set(key, next);
            list(next);
        } catch (e) {
            fail(e);
        } finally {
            wait(false);
        }
    }
    return (
        <>
            <h2>{t('Furniture sets', 'Sestavy nábytku')}</h2>
            <p>
                {t(
                    'Select up to 100 objects to save a set. Choose a set, then click on the plan.',
                    'Vyberte až 100 objektů a uložte sestavu. Vyberte sestavu a klikněte do plánu.',
                )}
            </p>
            <div className="row">
                <button
                    className="primary"
                    disabled={!rows || busy || !selection.length || selection.length > 100}
                    onClick={() => void change({ id: id(), name: '', items: selection })}
                >
                    {t('Save selection', 'Uložit výběr')} ({selection.length})
                </button>
                <button onClick={() => turn((angle + 90) % 360)}>↻ {angle}°</button>
            </div>
            <div className="templates">
                {[...(rows ?? []), ...starters(t)].map((kit) => {
                    const items = structuredClone(kit.items).map((i) => ({ ...i, locked: false }));
                    rotate(items, angle);
                    const plan = { ...blank(''), items };
                    const b = bounds(plan);
                    return (
                        <article key={kit.id}>
                            <button
                                onClick={() =>
                                    place(
                                        items.map((i) => ({
                                            ...i,
                                            x: i.x - b.x - b.w / 2,
                                            y: i.y - b.y - b.h / 2,
                                            locked: false,
                                            group: undefined,
                                            id: id(),
                                        })),
                                    )
                                }
                            >
                                <img alt="" src={summary(plan).thumbnail} />
                                {kit.name}
                            </button>
                            {rows?.includes(kit) && (
                                <div className="row">
                                    <button disabled={busy} onClick={() => void change(kit)}>
                                        {t('Rename', 'Přejmenovat')}
                                    </button>
                                    <button disabled={busy} onClick={() => void change(kit, true)}>
                                        {t('Delete', 'Smazat')}
                                    </button>
                                </div>
                            )}
                        </article>
                    );
                })}
            </div>
        </>
    );
}
