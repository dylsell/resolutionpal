export function hostedSupportUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const liveLink = /^\/(?!test_)[A-Za-z0-9_-]{8,128}$/;
    if (url.origin === 'https://buy.stripe.com' && !url.username && !url.password && liveLink.test(url.pathname)) {
      return url.href;
    }
  } catch {
    return undefined;
  }
}
