import type { Metadata, Viewport } from 'next';
import './globals.css';
import './companion.css';
import '@fontsource-variable/fredoka/index.css';
import '@fontsource-variable/nunito/index.css';
import './workshop.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://resolutionpal.com'),
  title: { default: 'Resolution Pal — Make a resolution you’ll actually love', template: '%s · Resolution Pal' },
  description:
    'A playful interview with Pal. One meaningful resolution. Make a personal plan for your first week and the year ahead. Free, with no signup.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Make a resolution you’ll actually love',
    description:
      'Meet Pal, your goal buddy. Tap through a playful interview and build a year you can look forward to.',
    url: 'https://resolutionpal.com',
    siteName: 'Resolution Pal',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Resolution Pal',
    description: 'Turn one meaningful goal into a plan that fits your real life.',
  },
  robots: { index: true, follow: true },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#fbf7ef' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        {process.env.PAL_SAMPLE === '1' && !process.env.RENDER && (
          <div className="demo-note no-print">
            Interactive demo · Sample answers and plans, no live AI or search
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
