import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';
import { WEB_TITLE, WEB_DESCRIPTION } from '../src/constants/seo';
import { WEB_COMPAT_POLYFILL_SCRIPT } from '../src/utils/webPolyfills';

export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <title>{WEB_TITLE}</title>
        <meta name="description" content={WEB_DESCRIPTION} />
        <meta name="keywords" content="group trip planner, group vacation planning app, split travel expenses, activity voting app, bachelorette trip planning, family vacation app, group road trip planner, vacation tracker, shared trip organizer" />
        {/* web.vacationist.app is the authenticated app, not a marketing surface —
            vacationist.app owns SEO. Reinforced by the X-Robots-Tag header in
            vercel.json and the full Disallow in public/robots.txt. */}
        <meta name="robots" content="noindex, nofollow" />
        <meta name="theme-color" content="#0F0F0F" />
        <meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)" />
        <link rel="canonical" href="https://web.vacationist.app/" />
        <meta property="og:title" content={WEB_TITLE} />
        <meta property="og:description" content="The free group trip planning app. Vote on activities, split travel expenses, share packing lists, manage accommodations — all in one place. No account needed to join." />
        <meta property="og:url" content="https://web.vacationist.app/" />
        <meta property="og:type" content="website" />
        <meta property="og:image" content="https://vacationist.app/og-image.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:site_name" content="Vacationist" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={WEB_TITLE} />
        <meta name="twitter:description" content="The free group trip planner. Vote on activities, split expenses, share packing lists — perfect for group vacations, road trips, and bachelorette trips." />
        <meta name="twitter:image" content="https://vacationist.app/og-image.png" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              "name": "Vacationist",
              "url": "https://web.vacationist.app/",
              "applicationCategory": "TravelApplication",
              "description": "The free group trip planning app. Vote on activities, split travel expenses, share packing lists, and manage accommodations — all in one place.",
              "keywords": "group trip planner, group vacation planning app, split travel expenses, activity voting app, bachelorette trip planning, family vacation app, shared trip organizer",
              "offers": { "@type": "Offer", "price": "0", "priceCurrency": "EUR" },
            }),
          }}
        />
        {/*
          Apply the stored theme preference to <html> before React mounts so
          react-native-css-interop's MutationObserver reads the correct class
          when the NativeWind stylesheet is injected — preventing FOUC and the
          dark-mode-resets-on-refresh bug.
        */}
        {/*
          Polyfill ES2022/ES2023 globals missing on older browsers (Object.hasOwn,
          Array.prototype.at, Array.prototype.findLast — seen on Chrome Mobile 90 /
          Android 11, Sentry REACT-NATIVE-Q/Y/Z/10). Blocking <head> script so it
          runs before both the Metro bundle and third-party scripts (Vercel Speed
          Insights) evaluate. Native builds are unaffected (Hermes already has them).
        */}
        <script
          dangerouslySetInnerHTML={{
            __html: WEB_COMPAT_POLYFILL_SCRIPT,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('mmkv:theme_preference');var colorful=t===null||t==='colorful';var dark=!colorful&&(t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches));document.documentElement.classList.toggle('dark',dark);document.documentElement.classList.toggle('colorful',colorful);document.documentElement.style.backgroundColor=colorful?'#FDA444':dark?'#0F0F0F':'#FFFFFF';}catch(e){}})();`,
          }}
        />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
