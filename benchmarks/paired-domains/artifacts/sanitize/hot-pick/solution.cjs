const fs = require('node:fs');
const sanitizeHtml = require('sanitize-html');

function isAbsoluteHttps(href) {
  // URL parsing alone would silently trim controls or repair missing slashes.
  if (typeof href !== 'string' || !/^https:\/\/[^/?#\\]/i.test(href) ||
      /[\s\p{Cc}\\]/u.test(href)) {
    return false;
  }
  return URL.canParse(href);
}

const policy = {
  allowedTags: ['p', 'b', 'strong', 'i', 'em', 'a'],
  allowedAttributes: { a: ['href'] },
  allowedSchemes: ['https'],
  allowProtocolRelative: false,
  nonTextTags: ['script', 'style', 'svg', 'math', 'template'],
  transformTags: {
    a(tagName, { href }) {
      return { tagName, attribs: isAbsoluteHttps(href) ? { href } : {} };
    }
  }
};

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (typeof input?.html !== 'string') {
    throw new TypeError('Expected a string in html');
  }
  process.stdout.write(JSON.stringify({ html: sanitizeHtml(input.html, policy) }) + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
