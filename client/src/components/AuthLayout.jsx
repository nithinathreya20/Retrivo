/**
 * Full-page layout for login and register, without the app header and footer.
 * Exactly one screen tall, and the page itself never scrolls. Wide screens:
 * what Retrivo does on the left, the form on the right. Phones and tablets: the
 * logo and the form only. If the form can't fit (a tiny screen, zoom, long error
 * messages), the form area scrolls on its own so no field is ever out of reach.
 */
export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="grid h-dvh overflow-hidden bg-white lg:grid-cols-2">
      <main id="main" className="flex overflow-y-auto px-6 py-4 sm:px-10 sm:py-6">
        {/* m-auto centres the form, and still lets it scroll from the top when it's taller. */}
        <div className="m-auto w-full max-w-md">
          <div className="mb-4 flex items-center gap-2 text-xl font-bold tracking-tight text-brand-900 lg:hidden">
            <img src="/logo-mark.svg" alt="" className="h-8 w-auto" />
            Retrivo
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            {title}
          </h1>
          {/* The subtitle is extra: left out on very short screens so the form fits. */}
          {subtitle && (
            <p className="mt-1 text-sm text-slate-600 [@media(max-height:680px)]:hidden">
              {subtitle}
            </p>
          )}
          <div className="mt-5 sm:mt-6">{children}</div>
          {footer && (
            <div className="mt-4 text-center sm:mt-6 text-sm text-slate-600">{footer}</div>
          )}
        </div>
      </main>

      <aside
        aria-label="About Retrivo"
        className="relative hidden overflow-hidden bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 px-16 py-12 text-white lg:order-first lg:block"
      >
        <div
          aria-hidden="true"
          className="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-brand-400/20 blur-3xl"
        />
        <div className="relative mx-auto flex h-full max-w-lg flex-col justify-between gap-8">
          {/* The logo is navy, so it sits on a white tile to stay visible here. */}
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-white p-2 shadow-sm">
              <img src="/logo-mark.svg" alt="" className="h-8 w-auto" />
            </span>
            <span className="text-xl font-bold tracking-tight">Retrivo</span>
          </div>

          <div>
            <h2 className="text-3xl font-semibold tracking-tight lg:text-4xl">
              Lost something on campus? Let&apos;s get it back.
            </h2>
            <p className="mt-4 text-brand-100 lg:text-lg">
              Retrivo connects people who lost items with the people who found them, without
              exposing the details only the real owner would know.
            </p>
            {/* Left out on short windows, so the panel never needs to scroll. */}
            <ul className="mt-10 space-y-6 [@media(max-height:720px)]:hidden">
              {FEATURES.map(({ title: feature, text }) => (
                <li key={feature} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15"
                  >
                    <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                      <path
                        fillRule="evenodd"
                        d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4l3.3 3.29 7.3-7.29a1 1 0 0 1 1.4 0Z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </span>
                  <div>
                    <p className="font-medium">{feature}</p>
                    <p className="text-sm text-brand-100">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-sm text-brand-200">Retrivo · privacy-first campus lost and found</p>
        </div>
      </aside>
    </div>
  );
}

const FEATURES = [
  {
    title: 'Private details stay private',
    text: 'Finders keep identifying details hidden, so only the real owner can prove an item is theirs.',
  },
  {
    title: 'The finder checks every claim',
    text: 'Owners describe the item, and the finder compares it with the private details before approving.',
  },
  {
    title: 'Contact only after approval',
    text: 'Handover instructions and contact details are shared once a claim is approved.',
  },
];
