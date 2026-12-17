/**
 * Prefix for files in /public. Empty in local development; set to "/owow-website" when the site is built
 * for the GitHub Pages preview, which lives under that sub-path. Next adds the prefix to <Link> by itself,
 * but not to plain <img src> or fetch() URLs — route those through asset().
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const asset = (path: string) => `${BASE_PATH}${path}`;
