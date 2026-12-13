import { price, observed, type T, type Prices } from './analysis';
import type { Sample } from './score';
export const rates = [30, 50, 70, 90];
export const currency = (n: number) => '$' + n.toFixed(4);
export function Pricing({ v, set, rows, t }: { v: Prices; set: (v: Prices) => void; rows: Sample[]; t: T }) {
    const obs = observed(rows),
        selected = price(v, v.accept, 1);
    function field(key: Exclude<keyof Prices, 'date'>, label: string, max = 10000) {
        return (
            <label>
                {label}
                <input
                    type="number"
                    step="any"
                    min={0}
                    max={max}
                    value={v[key]}
                    onChange={(e) => {
                        const value = Math.min(max, Math.max(0, +e.target.value));
                        set({
                            ...v,
                            [key]: value,
                            ...(key === 'accept' ? { expire: Math.min(v.expire, 100 - value) } : {}),
                        });
                    }}
                />
            </label>
        );
    }
    return (
        <div className="costGrid">
            <section className="paper">
                <h2>{t('Scenario inputs', 'Vstupy scénáře')}</h2>
                <p>
                    {t(
                        'Illustrative USD assumptions. Enter current rates and fees before using the results.',
                        'Ilustrační hodnoty v USD. Před použitím výsledků zadejte aktuální kurzy a poplatky.',
                    )}
                </p>
                {obs.requests > 0 && (
                    <button
                        onClick={() =>
                            set({
                                ...v,
                                architecture: obs.architecture,
                                furniture: obs.furniture ?? v.furniture,
                                retry: obs.retry,
                                completion: obs.completion,
                            })
                        }
                    >
                        {t('Copy observed costs', 'Načíst naměřené náklady')}
                    </button>
                )}
                <div className="fields">
                    {field('architecture', t('Recognition / call', 'Rozpoznání za volání'))}
                    {field('furniture', t('Furniture / call', 'Vybavení za volání'))}
                    {field('completion', t('Previews delivered %', 'Dodané náhledy %'), 100)}
                    {field('retry', t('Extra attempts %', 'Opakování %'), 100)}
                    {field('furnish', t('Furnishing requests %', 'Žádosti o vybavení %'), 100)}
                    {field('hosting', t('Hosting / import', 'Provoz za import'))}
                    {field('storage', t('Storage / preview', 'Úložiště za náhled'))}
                    {field('fee', t('Payment fee %', 'Platební poplatek %'), 25)}
                    {field('fixed', t('Fee / purchase', 'Poplatek za nákup'))}
                    {field('czk', 'CZK / USD')}
                    {field('eur', 'EUR / USD')}
                    <label>
                        {t('Rate date', 'Datum kurzu')}
                        <input type="date" value={v.date} onChange={(e) => set({ ...v, date: e.target.value })} />
                    </label>
                    {field('accept', t('Accepted %', 'Přijato %'), 100)}
                    {field('expire', t('Expired %', 'Vypršelo %'), 100 - v.accept)}
                </div>
            </section>
            <div>
                <section className="paper">
                    <div className="eyebrow">
                        {t('Price floor · 75% gross margin', 'Minimální cena · hrubá marže 75 %')}
                    </div>
                    <h2>{t('Per credit before tax', 'Za kredit bez daně')}</h2>
                    {v.czk <= 0 || v.eur <= 0 || !v.date || !selected ? (
                        <p role="alert">
                            {t(
                                'Check exchange rates, payment fee and completion rates.',
                                'Zkontrolujte kurzy, poplatky a míry dokončení.',
                            )}
                        </p>
                    ) : (
                        <>
                            <div className="costHero">
                                <strong>{selected.czk.toFixed(2)} Kč</strong>
                                <strong>€{selected.eur.toFixed(2)}</strong>
                            </div>
                            <p>
                                {t('Single purchase at', 'Samostatný nákup při')} {v.accept}%{' '}
                                {t('acceptance', 'přijetí')}
                            </p>
                            <table>
                                <thead>
                                    <tr>
                                        <th>{t('Accepted', 'Přijato')}</th>
                                        <th>{t('Single credit', 'Jeden kredit')}</th>
                                        <th>{t('Five-pack · each', 'Balíček 5 · za kus')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rates.map((rate) => (
                                        <tr key={rate}>
                                            <td>{rate}%</td>
                                            {[1, 5].map((q) => {
                                                const p = price(v, rate, q)!;
                                                return (
                                                    <td key={q}>
                                                        <b>{p.czk.toFixed(2)} Kč</b> · €{p.eur.toFixed(2)}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <h3>{t('Modeled unit costs', 'Modelové jednotkové náklady')}</h3>
                            {[
                                [t('Per import', 'Za import'), selected.perAttempt],
                                [t('Per preview', 'Za náhled'), selected.preview],
                                [t('Per accepted plan', 'Za přijatý plán'), selected.cost],
                                [
                                    t('Rejected preview cost per import', 'Náklad na odmítnutí za import'),
                                    selected.rejected,
                                ],
                                [
                                    t('Expired preview cost per import', 'Náklad na vypršení za import'),
                                    selected.expired,
                                ],
                            ].map(([label, n]) => (
                                <p className="between" key={label}>
                                    {label}
                                    <b>{currency(+n)}</b>
                                </p>
                            ))}
                        </>
                    )}
                </section>
                <section className="paper">
                    <h3>{t('Commercial approval pending', 'Obchodní schválení čeká')}</h3>
                    <p>
                        {t(
                            'Verify willingness to pay before setting a retail price. Stripe remains in test mode.',
                            'Před stanovením ceny ověřte ochotu zákazníků platit. Stripe zůstává v testovacím režimu.',
                        )}
                    </p>
                </section>
            </div>
        </div>
    );
}
