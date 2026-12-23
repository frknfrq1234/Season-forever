// A copy of the website for a host that does not allow running a business there (GitHub Pages):
// visitors cannot order, book or send forms. The owner's admin still works, so the content can be
// managed. Switched on at build time by .github/workflows/publish-preview.yml.
export const isPreview = import.meta.env.VITE_PREVIEW_ONLY === 'true'

export const PREVIEW_DESCRIPTION = 'Jammu & Kashmiri favourites and comfortable rooms at Season Forever. See our menu, rooms and photos.'

/** Photos shipped with the site are stored as "/images/…": add the folder the site is published under. */
export const asset = (url: string) => (url.startsWith('/') && !url.startsWith('//') ? import.meta.env.BASE_URL + url.slice(1) : url)

/** The same for addresses of pages on this site, such as "/admin". */
export const sitePath = asset
