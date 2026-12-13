import { rotate, selectedItems, unitsOf } from './arrange';
import {
    Copy,
    Lock,
    Unlock,
    Group,
    Ungroup,
    Repeat,
    AlignHorizontalDistributeCenter,
    Trash2,
    RotateCw,
    Focus,
} from 'lucide-react';
import { id, usePlan } from './model';
import type { Selection } from './Drawing';
export default function SelectionBar({
    sel,
    t,
    duplicate,
    erase,
    focus,
    context,
    open,
}: {
    open: (s: string) => void;
    duplicate: () => void;
    erase: () => void;
    focus: () => void;
    context?: { x: number; y: number };
} & Selection) {
    const { plan, edit } = usePlan(),
        items = selectedItems(plan, sel),
        locked = items.some((i) => i.locked),
        grouped = items.some((i) => i.group);
    if (!items.length) return null;

    return (
        <div
            className="selection strip"
            style={context ? { left: context.x, top: context.y, bottom: 'auto', transform: 'none' } : undefined}
        >
            <button
                title={t('Lock / Unlock', 'Zamknout / odemknout')}
                onClick={() =>
                    edit((d) => d.items.filter((i) => sel.includes(i.id)).forEach((i) => (i.locked = !locked)))
                }
            >
                {locked ? <Unlock /> : <Lock />}
            </button>
            <button title={t('Fit selection', 'Přiblížit výběr')} onClick={focus}>
                <Focus />
            </button>
            {unitsOf(items).length > 1 && (
                <button title={t('Arrange', 'Uspořádat')} onClick={() => open('arrange')}>
                    <AlignHorizontalDistributeCenter />
                    {t('Arrange', 'Uspořádat')}
                </button>
            )}
            {!locked && (
                <>
                    <button title={t('Copy selection', 'Kopírovat výběr')} onClick={duplicate}>
                        <Copy />
                    </button>
                    <button
                        title={t('Rotate', 'Otočit')}
                        onClick={() => edit((d) => rotate(selectedItems(d, sel), 90))}
                    >
                        <RotateCw />
                    </button>
                    <button title={t('Repeat', 'Opakovat')} onClick={() => open('repeat')}>
                        <Repeat />
                        {t('Repeat', 'Opakovat')}
                    </button>
                    {(items.length > 1 || grouped) && (
                        <>
                            <button
                                title={t('Group / Ungroup', 'Seskupit / rozdělit')}
                                onClick={() =>
                                    edit((d) => {
                                        const g = grouped ? undefined : id();
                                        d.items.filter((i) => sel.includes(i.id)).forEach((i) => (i.group = g));
                                    })
                                }
                            >
                                {grouped ? <Ungroup /> : <Group />}
                            </button>
                        </>
                    )}
                    <button title={t('Remove selection', 'Odstranit výběr')} onClick={erase}>
                        <Trash2 />
                    </button>
                </>
            )}
        </div>
    );
}
