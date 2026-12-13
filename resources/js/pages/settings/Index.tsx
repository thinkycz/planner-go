import { Form } from '@inertiajs/react';
import { LocaleField, SubmitButton, TextField } from '../../components/account-ui';
import { useAccountPage } from '../../i18n';
import AccountLayout from '../../layouts/AccountLayout';

const cardClass = 'rounded-2xl border border-outline-glass bg-white p-6 shadow-sm';
const actionsClass = 'flex justify-end border-t border-outline-glass pt-4';

export default function SettingsPage() {
    const { t, user, app } = useAccountPage();

    const cs = app.locale === 'cs';
    return (
        <AccountLayout title={t('settings')}>
            <header>
                <h1 className="font-heading text-2xl font-bold tracking-tight">{t('settings')}</h1>
                <p className="mt-1 text-sm text-on-surface-variant">{t('settingsSubtitle')}</p>
            </header>
            <section className={cardClass}>
                <h2 className="mb-4 font-heading text-base font-bold">{t('profile')}</h2>
                <Form
                    key={`${user?.email}:${app.locale}`}
                    action="/settings/profile"
                    method="post"
                    className="space-y-5"
                    errorBag="profile"
                >
                    {({ errors, processing }) => (
                        <>
                            <TextField
                                id="email"
                                label={t('email')}
                                type="email"
                                defaultValue={user?.email}
                                autoComplete="email"
                                error={errors.email}
                            />
                            <LocaleField error={errors.locale} />
                            <div className={actionsClass}>
                                <SubmitButton disabled={processing}>{t('saveProfile')}</SubmitButton>
                            </div>
                        </>
                    )}
                </Form>
            </section>
            <section className={cardClass}>
                <h2 className="mb-4 font-heading text-base font-bold">{t('passwordSection')}</h2>
                <Form
                    action="/settings/password"
                    method="post"
                    className="space-y-5"
                    errorBag="password"
                    resetOnSuccess
                    resetOnError
                >
                    {({ errors, processing }) => (
                        <>
                            <TextField
                                id="current_password"
                                label={t('currentPassword')}
                                type="password"
                                autoComplete="current-password"
                                error={errors.current_password}
                            />
                            <TextField
                                id="password"
                                label={t('newPassword')}
                                type="password"
                                autoComplete="new-password"
                                error={errors.password}
                            />
                            <div className={actionsClass}>
                                <SubmitButton disabled={processing}>{t('savePassword')}</SubmitButton>
                            </div>
                        </>
                    )}
                </Form>
            </section>
            <section className={cardClass}>
                <h2 className="mb-4 font-bold">{cs ? 'Smazat účet' : 'Delete account'}</h2>
                <p>
                    {cs
                        ? 'Trvale odstraní všechny cloudové projekty, odkazy a sestavy. Nejdříve si stáhněte kopie.'
                        : 'Permanently remove all cloud projects, links and furniture sets. Download copies first.'}
                </p>
                <Form
                    action="/account"
                    method="delete"
                    onBefore={() => confirm(cs ? 'Trvale smazat účet?' : 'Permanently delete your account?')}
                    resetOnError
                >
                    {({ processing, errors }) => (
                        <>
                            <label>
                                {t('currentPassword')}
                                <input
                                    className="m-2 border p-2"
                                    name="current_password"
                                    required
                                    type="password"
                                    autoComplete="current-password"
                                />
                            </label>
                            {errors.current_password && (
                                <p role="alert">{cs ? 'Zkontrolujte heslo' : 'Check your password'}</p>
                            )}
                            <button type="submit" className="p-3 text-red-700" disabled={processing}>
                                {cs ? 'Smazat účet' : 'Delete account'}
                            </button>
                        </>
                    )}
                </Form>
            </section>
        </AccountLayout>
    );
}
