/**
 * nb-NO thousands formatting without Intl: 1912 → "1 912" (no-break space, like
 * Intl.NumberFormat("nb-NO")). Its own module so server code can use it
 * without importing home-facts.ts, which reads valg/st-2025.json.
 */
export const nb = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
