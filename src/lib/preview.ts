// A display-only copy of the website, for a host that does not allow running a business there
// (GitHub Pages): no ordering, booking, forms or staff sign-in. It is switched on at build time by
// .github/workflows/publish-preview.yml. Ordinary builds are the full website.
export const isPreview = import.meta.env.VITE_PREVIEW_ONLY === 'true'

export const PREVIEW_DESCRIPTION = 'A display-only preview of the Season Forever website. Ordering and booking are switched off.'

/** Photos shipped with the site are stored as "/images/…": add the folder the site is published under. */
export const asset = (url: string) => (url.startsWith('/') && !url.startsWith('//') ? import.meta.env.BASE_URL + url.slice(1) : url)
