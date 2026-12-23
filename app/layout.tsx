import type { Metadata, Viewport } from 'next';
import './globals.css';
import './companion.css';
import '@fontsource-variable/fredoka/index.css';
import '@fontsource-variable/nunito/index.css';
import './workshop.css';

const title = 'Make your best resolution yet';
const description =
  'Answer 12–20 quick questions with Pal. Get a resolution that fits your life and a Markdown brief your AI agent can use to keep you accountable. Free, no sign-up.';

export const metadata: Metadata = {
  metadataBase: new URL('https://resolutionpal.com'),
  title: { default: 'Resolution Pal — ' + title, template: '%s · Resolution Pal' },
  description,
  alternates: { canonical: '/' },
  openGraph: {
    title,
    description,
    url: 'https://resolutionpal.com',
    siteName: 'Resolution Pal',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Resolution Pal',
    description,
  },
  robots: { index: true, follow: true },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#e9f6ff' };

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
