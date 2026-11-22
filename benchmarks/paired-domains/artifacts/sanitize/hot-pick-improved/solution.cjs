const fs = require('node:fs');
const sanitizeHtml = require('sanitize-html');

function validHref(value) {
  // Check the decoded spelling before URL parsing can normalize whitespace
  // or repair a missing authority. Parse without a base to validate the host.
  return typeof value === 'string' &&
    /^https:\/\/[^/\\?#]/i.test(value) &&
    !/[\s\p{Cc}\\]/u.test(value) &&
    URL.canParse(value);
}

const policy = {
  allowedTags: ['p', 'b', 'strong', 'i', 'em', 'a'],
  allowedAttributes: { a: ['href'] },
  allowedSchemes: ['https'],
  allowProtocolRelative: false,
  nonTextTags: ['script', 'style', 'svg', 'math', 'template'],
  transformTags: {
    a(tagName, attributes) {
      const href = attributes.href;
      return { tagName, attribs: validHref(href) ? { href } : {} };
    }
  }
};

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (typeof input?.html !== 'string') {
    throw new TypeError('Expected a string html property');
  }
  const html = sanitizeHtml(input.html, policy);
  process.stdout.write(JSON.stringify({ html }) + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
