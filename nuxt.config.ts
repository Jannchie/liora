import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import jannchieFillIcons from './app/assets/icons/jannchie-fill.json'
import jannchieIcons from './app/assets/icons/jannchie.json'

const arthashWasmPath = fileURLToPath(new URL('node_modules/arthash/wasm/pkg/arthash_wasm_bg.wasm', import.meta.url))

/**
 * Server-side depth estimation loads onnxruntime-node's native binding, which
 * in turn dlopen()s libonnxruntime.so — invisible to the file tracer. Ship the
 * Linux runtime libraries explicitly so the Docker image can run inference.
 */
function resolveOnnxRuntimeLinuxLibraries(): string[] {
  const requireFromTransformers = createRequire(createRequire(import.meta.url).resolve('@huggingface/transformers'))
  const root = dirname(requireFromTransformers.resolve('onnxruntime-node/package.json'))
  return ['x64', 'arm64'].flatMap(arch => {
    const directory = join(root, 'bin', 'napi-v6', 'linux', arch)
    return existsSync(directory) ? readdirSync(directory).map(name => join(directory, name)) : []
  })
}

function resolveDomains(): string[] {
  const domains = new Set<string>()
  const add = (value: string | undefined): void => {
    if (!value) {
      return
    }
    try {
      const host = new URL(value).host
      if (host) {
        domains.add(host)
      }
    } catch {
      // ignore invalid URLs
    }
  }

  add(process.env.S3_PUBLIC_BASE_URL)
  add(process.env.S3_ENDPOINT)
  return [...domains]
}

const resolveSiteEnv = (): string => process.env.SITE_ENV ?? process.env.NODE_ENV ?? 'development'

function resolveSiteUrl(siteEnv: string): string | undefined {
  const envUrl = process.env.NUXT_PUBLIC_I18N_BASE_URL ?? process.env.NUXT_PUBLIC_SITE_URL ?? process.env.SITE_URL
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim()
  }
  const isDev = process.env.NUXT_DEV === 'true' || process.env.NODE_ENV === 'development' || siteEnv === 'development'
  if (isDev) {
    return 'http://localhost:3000'
  }
  return undefined
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) {
    return defaultValue
  }
  const normalized = value.trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true
  }
  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false
  }
  return defaultValue
}

const siteName = 'Liora Gallery'
const siteDescription = 'A minimal gallery for photography and illustrations.'
const defaultLocale = 'zh-CN'
const pwaBackgroundColorLight = '#ffffff'
const pwaBackgroundColorDark = '#141416'

const siteEnv = resolveSiteEnv()
const siteUrl = resolveSiteUrl(siteEnv)
const siteIndexable = parseBoolean(process.env.SITE_INDEXABLE, true)

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: {
    enabled: true,

    timeline: {
      enabled: true,
    },
  },
  nitro: {
    externals: {
      // Keep the WASM binary in the server bundle so upload-time arthash
      // generation works in production images that only ship .output.
      traceInclude: [arthashWasmPath, ...resolveOnnxRuntimeLinuxLibraries()],
    },
  },
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      meta: [
        {
          key: 'viewport',
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
        },
        {
          key: 'theme-color-light',
          name: 'theme-color',
          content: pwaBackgroundColorLight,
          media: '(prefers-color-scheme: light)',
        },
        {
          key: 'theme-color-dark',
          name: 'theme-color',
          content: pwaBackgroundColorDark,
          media: '(prefers-color-scheme: dark)',
        },
      ],
      /*
       * Pre-hydration colour-mode setter.
       *
       * Why this is inline and synchronous (not a plugin):
       *   useColorMode only runs after Vue has hydrated. That leaves a window
       *   where the page renders in default (light) mode and then flashes to
       *   dark on JS execution. The script below runs before any CSS resolves,
       *   reads the same localStorage key our composable uses, and adds the
       *   class to <html> immediately — so the first paint is already correct.
       *
       * Storage key/values mirror `useColorMode({ storageKey, modes })` in
       * `components/U/ThemeToggle.vue`. Keep them in sync.
       */
      script: [
        {
          innerHTML: `(function(){try{var k='liora-color-mode';var v=localStorage.getItem(k);if(v){v=v.replace(/^['"]|['"]$/g,'');}var prefersDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var mode=v||'auto';var resolved=mode==='dark'||(mode!=='light'&&prefersDark)?'dark':'light';document.documentElement.classList.add(resolved);}catch(e){}})();`,
          tagPosition: 'head' as const,
        },
      ],
    },
  },
  runtimeConfig: {
    admin: {
      username: process.env.ADMIN_USERNAME ?? '',
      password: process.env.ADMIN_PASSWORD ?? '',
      sessionSecret: process.env.ADMIN_SESSION_SECRET ?? '',
    },
    ai: {
      openaiApiKey: process.env.OPENAI_API_KEY ?? '',
    },
    storage: {
      endpoint: process.env.S3_ENDPOINT ?? '',
      bucket: process.env.S3_BUCKET ?? '',
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
      publicBaseUrl: process.env.S3_PUBLIC_BASE_URL ?? '',
    },
    public: {
      sentry: {
        dsn: process.env.SENTRY_DSN ?? '',
        tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0'),
        sendDefaultPii: process.env.SENTRY_SEND_PII === 'true',
        environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'production',
      },
      social: {
        homepage: process.env.SOCIAL_HOMEPAGE ?? '',
        github: process.env.SOCIAL_GITHUB ?? '',
        twitter: process.env.SOCIAL_TWITTER ?? '',
        instagram: process.env.SOCIAL_INSTAGRAM ?? '',
        weibo: process.env.SOCIAL_WEIBO ?? '',
        youtube: process.env.SOCIAL_YOUTUBE ?? '',
        bilibili: process.env.SOCIAL_BILIBILI ?? '',
        tiktok: process.env.SOCIAL_TIKTOK ?? '',
        linkedin: process.env.SOCIAL_LINKEDIN ?? '',
      },
      imageDomains: resolveDomains(),
    },
  },
  modules: [
    '@nuxt/fonts',
    '@nuxt/hints',
    '@nuxt/image',
    '@nuxt/icon',
    '@nuxtjs/seo',
    '@nuxt/test-utils',
    '@nuxtjs/i18n',
    '@vite-pwa/nuxt',
    '@sentry/nuxt/module',
  ],
  i18n: {
    strategy: 'no_prefix',
    baseUrl: siteUrl,
    defaultLocale,
    langDir: 'locales',
    locales: [
      { code: 'zh-CN', name: '简体中文', file: 'zh-CN.json', language: 'zh-CN' },
      { code: 'en', name: 'English', file: 'en.json', language: 'en-US' },
      { code: 'ja', name: '日本語', file: 'ja.json', language: 'ja-JP' },
    ],
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'i18n_redirected',
      redirectOn: 'root',
    },
    vueI18n: './i18n.config.ts',
  },
  site: {
    url: siteUrl,
    name: siteName,
    description: siteDescription,
    defaultLocale,
    indexable: siteIndexable,
    env: siteEnv,
  },
  sitemap: {
    sitemapName: 'sitemap.xml',
    exclude: ['/admin/**', '/api/**'],
    defaults: {
      changefreq: 'weekly',
    },
  },
  robots: {
    sitemap: siteUrl ? [`${siteUrl}/sitemap.xml`] : [],
    disallow: ['/admin', '/admin/**', '/api/**'],
  },
  routeRules: {
    '/_ipx/**': {
      headers: {
        'cache-control': 'public, max-age=31536000, immutable',
      },
    },
  },
  ogImage: {
    defaults: {
      width: 1200,
      height: 630,
    },
  },
  fonts: {
    families: [
      // The interface leans on medium weight for hierarchy. Left to the
      // default only 400 is fetched, and the browser fakes every other
      // weight: 500 falls back to regular, 600 is smeared synthetic bold.
      { name: 'Inter', weights: [400, 500, 600] },
      { name: 'Noto Serif SC', provider: 'local', global: true },
      { name: 'Noto Serif JP', provider: 'local', global: true },
    ],
  },
  image: {
    domains: resolveDomains(),
    format: ['webp', 'avif', 'jpeg', 'jpg', 'png'],
    ipx: {
      // Resized variants must honor EXIF orientation: sharp neither rotates
      // nor keeps the orientation tag by default, so portrait shots rendered
      // sideways (stored File.width/height are display dimensions).
      sharpOptions: {
        autoOrient: true,
      },
    },
  },
  pwa: {
    registerType: 'autoUpdate',
    workbox: {
      navigateFallback: null,
    },
    manifest: {
      name: siteName,
      short_name: 'Liora',
      description: siteDescription,
      theme_color: pwaBackgroundColorLight,
      background_color: pwaBackgroundColorLight,
      start_url: '/',
      scope: '/',
      display: 'standalone',
      lang: defaultLocale,
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        { src: '/pwa-512x512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    },
  },
  icon: {
    // Subset vendored by `pnpm icons:generate`; brand logos come from simple-icons.
    customCollections: [jannchieIcons, jannchieFillIcons],
  },
  sentry: {
    sourceMapsUploadOptions: {
      org: 'jannchie-studio',
      project: 'liora',
    },
  },
  build: {
    // @mapette/vue ships .vue sources: the server bundle must compile them too.
    transpile: ['@mapette/vue'],
  },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      exclude: ['arthash'],
    },
  },
  sourcemap: {
    client: true,
  },
})
