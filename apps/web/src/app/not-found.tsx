import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3">
      <h1 className="text-lg font-semibold">404</h1>
      <Link className="text-indigo-600 hover:underline" href="/">
        ←
      </Link>
    </main>
  );
}
