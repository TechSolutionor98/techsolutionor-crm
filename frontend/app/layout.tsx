import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Partnership CRM | Tech Solutionor', description: 'Independent Tech Solutionor Partnership CRM.' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      {/* Extensions such as ColorZilla can add attributes to body before hydration. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
