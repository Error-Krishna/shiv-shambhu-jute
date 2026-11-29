import { ResetPasswordPanel } from '@/features/auth/ResetPasswordPanel';

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-lg border border-stone-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-stone-900">Owner Password Recovery</h1>
        <p className="mt-1 text-sm text-stone-600">
          Request a single-use recovery token and reset your owner password.
        </p>
        <div className="mt-6">
          <ResetPasswordPanel />
        </div>
      </div>
    </main>
  );
}
