import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Jute Business Management System',
  description: 'Manufacturing & trading operations platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
