/** Return a Dutch display name for a Radio-Browser region code. */
export function countryName(code: string, fallback = ""): string {
  return (
    new Intl.DisplayNames(["nl"], { type: "region" }).of(code.toUpperCase()) ||
    fallback
  );
}
