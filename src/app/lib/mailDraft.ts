/** Build a desktop mail link without escaping the address's structural @. */
export function buildMailto(recipient: string, subject: string, body: string): string {
  const address = recipient.trim();
  const separator = address.lastIndexOf("@");
  const to =
    separator < 0
      ? encodeURIComponent(address)
      : encodeURIComponent(address.slice(0, separator)) +
        "@" +
        encodeURIComponent(address.slice(separator + 1));
  const lineBreaks = body.replace(/\r\n|\r|\n/g, "\r\n");

  return "mailto:" + to +
    "?subject=" + encodeURIComponent(subject) +
    "&body=" + encodeURIComponent(lineBreaks);
}
