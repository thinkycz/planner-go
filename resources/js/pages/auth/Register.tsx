import { Form, Link } from '@inertiajs/react';
import { LocaleField, SubmitButton, TextField, textLinkClass } from '../../components/account-ui';
import { useAccountPage } from '../../i18n';
import AuthLayout from '../../layouts/AuthLayout';

export default function Register() {
    const { t, url, app } = useAccountPage();

    return (
        <AuthLayout title={t('register')} subtitle={t('registerSubtitle')}>
            <Form
                action="/register"
                onStart={() => {
                    sessionStorage.removeItem('planner-transfer');
                    if (url.includes('transfer=1')) {
                        const email = document.querySelector<HTMLInputElement>('#email')!.value.trim().toLowerCase();
                        sessionStorage.setItem('planner-transfer', email);
                    }
                }}
                onError={() => sessionStorage.removeItem('planner-transfer')}
                method="post"
                className="space-y-5"
                resetOnError={['password', 'password_confirmation']}
            >
                {({ errors, processing }) => (
                    <>
                        <TextField
                            id="email"
                            label={t('email')}
                            type="email"
                            autoComplete="email"
                            error={errors.email}
                        />
                        <TextField
                            id="password"
                            label={t('password')}
                            type="password"
                            autoComplete="new-password"
                            error={errors.password}
                        />
                        <TextField
                            id="password_confirmation"
                            label={t('confirmPassword')}
                            type="password"
                            autoComplete="new-password"
                            error={errors.password_confirmation}
                        />
                        <LocaleField error={errors.locale} />
                        <SubmitButton className="w-full" disabled={processing}>
                            {t('registerSubmit')}
                        </SubmitButton>
                    </>
                )}
            </Form>
            <p className="text-center text-xs text-on-surface-variant">
                {t('haveAccount')}{' '}
                <Link href="/login" className={textLinkClass}>
                    {t('login')}
                </Link>
            </p>
            <div className="flex justify-center gap-4 text-xs">
                <a href="/privacy" target="_blank" rel="noreferrer">
                    {app.locale === 'cs' ? 'Soukromí' : 'Privacy'}
                </a>
                <a href="/terms" target="_blank" rel="noreferrer">
                    {app.locale === 'cs' ? 'Podmínky použití' : 'Terms of use'}
                </a>
            </div>
        </AuthLayout>
    );
}
