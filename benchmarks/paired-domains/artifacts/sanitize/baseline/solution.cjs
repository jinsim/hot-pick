'use strict';

const { readFileSync } = require('node:fs');
const sanitizeHtml = require('sanitize-html');

function isAbsoluteHttps(value) {
  // Check the decoded attribute before URL parsing can normalize away controls.
  if (typeof value !== 'string' || !/^https:\/\/[^/\\?#]/i.test(value) ||
      /[\s\p{Cc}\\]/u.test(value)) return false;

  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '';
  } catch {
    return false;
  }
}

const policy = {
  allowedTags: ['p', 'b', 'strong', 'i', 'em', 'a'],
  allowedAttributes: { a: ['href'] },
  nonTextTags: ['script', 'style', 'svg', 'math', 'template'],
  allowedSchemes: ['https'],
  allowProtocolRelative: false,
  transformTags: {
    a(tagName, attributes) {
      const href = attributes.href;
      return { tagName, attribs: isAbsoluteHttps(href) ? { href } : {} };
    }
  }
};

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  if (typeof input?.html !== 'string') throw new TypeError('Expected a string html field.');
  const html = sanitizeHtml(input.html, policy);
  process.stdout.write(JSON.stringify({ html }) + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
