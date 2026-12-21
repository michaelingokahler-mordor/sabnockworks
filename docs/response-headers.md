# Response headers for sabnockworks.com

GitHub Pages serves the site directly. Keep Enforce HTTPS enabled. Cloudflare Web Analytics alone cannot set HTTP response headers. Do not change DNS, proxy status or TLS mode solely to apply this list.

The HTML contains a referrer policy and a content security policy. The game entry points have a separate, less restrictive policy for their runtimes. If a trusted reverse proxy is deployed later, test the following response headers on a staging hostname first.

```http
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Content-Security-Policy: frame-ancestors 'self'
```

Check external game embeds before restricting framing. Add required parent origins explicitly, or exclude the relevant game paths. Keep the existing HTML policies. Check JavaScript, module, CSS and WASM MIME types, audio seeking, PDFs, game startup, YouTube and analytics in a browser.

Only after verifying TLS for both the apex and www host and confirming there are no redirect loops, start with a short HSTS lifetime on the HTTPS response.

```http
Strict-Transport-Security: max-age=300
```

Keep subdomains and preload out of scope. Increase the lifetime only after stable operation. On failure remove the new rules, serve max-age=0 over working HTTPS for HSTS and retest HTTP and HTTPS on both hosts. Never switch to a plaintext origin connection to fix redirects.
