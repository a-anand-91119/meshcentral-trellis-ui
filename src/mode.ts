/** True when the app talks to a MeshCentral server ("npm run live"), false when it shows sample data. Fixed at build time. */
export const LIVE = import.meta.env.MODE === 'live';
export const VERSION: string = import.meta.env.VITE_VERSION;
/** The folder this app is in, such as /next/ or /customer/next/. Several domains can share one address, so what is kept in the browser carries it. */
export const place = new URL('.', document.baseURI).pathname;
