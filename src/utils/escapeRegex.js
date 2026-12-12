// Escape characters that have special meaning in regular expressions, so a
// search for "a.b" matches a literal dot and "(" cannot crash the query.
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
