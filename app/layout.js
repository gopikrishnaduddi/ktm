import './globals.css';

export const metadata = {
  title: 'KTM Bikeville · Ready to Race',
  description: 'Walk into the KTM Bikeville showroom on MG Road, Bengaluru: five bikes, a riders gallery and a test ride waiting.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0b0b0c',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/saira-latin.woff2" as="font" type="font/woff2" crossOrigin="" />
        {/* Text is only hidden by script: without it everything is simply there. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(d){var e=d.documentElement;e.classList.add('js');try{if(matchMedia('(hover: none), (pointer: coarse)').matches)e.classList.add('touch');if(matchMedia('(prefers-reduced-motion: reduce)').matches)e.classList.add('reduced');}catch(_){}})(document)",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
