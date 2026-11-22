'use strict';
const {JSDOM} = require('jsdom');
const createDOMPurify = require('./.hot-pick/sources/cure53__DOMPurify/f8bd12e111f5e6a87b32531c3a9db8aa27803c82/dist/purify.cjs.js');
// Default jsdom settings: do not execute scripts or load subresources.
const window = new JSDOM('').window;
const purifier = createDOMPurify(window);
if (!purifier.isSupported) throw new Error('Sanitizer unavailable');
purifier.addHook('uponSanitizeAttribute', (node, data) => {
  if (data.attrName !== 'href') return;
  // Attribute values have already been HTML-entity decoded by the parser.
  // Restrict to absolute HTTPS with no embedded control characters.
  let valid = node.nodeName.toLowerCase() === 'a' && /^https:\/\//i.test(data.attrValue) && !/[\u0000-\u0020\u007f]/.test(data.attrValue);
  try { valid = valid && new URL(data.attrValue).protocol === 'https:'; }
  catch { valid = false; }
  data.keepAttr = valid;
});
function sanitize(html) {
  if (typeof html !== 'string') throw new TypeError('HTML must be a string');
  return purifier.sanitize(html, {
    ALLOWED_TAGS: ['b','strong','i','em','p','a'], ALLOWED_ATTR: ['href'],
    ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false,
    ALLOWED_NAMESPACES: ['http://www.w3.org/1999/xhtml'],
    ADD_FORBID_CONTENTS: ['svg','math','script','style','template'],
    ALLOWED_URI_REGEXP: /^https:\/\//i
  });
}
module.exports = {sanitize};
if (require.main === module) {
  let input = ''; process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => input += chunk);
  process.stdin.on('end', () => process.stdout.write(sanitize(input)));
}
