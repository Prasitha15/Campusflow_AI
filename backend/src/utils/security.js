/**
 * Prompt-injection protection.
 * 1. scanText()   - detects instruction-like / role-spoofing / approval-forcing content.
 * 2. sanitizeText() - normalises, strips control chars + role tokens, neutralises matches, truncates.
 * 3. wrapUntrusted() - fences student text so the model treats it as data.
 * 4. Model output is never executed; agents validate it against whitelists (see agents/).
 * 5. LLM has no tool access: only agents call tools, and every tool call is authorised centrally.
 */
const PATTERNS = [
  ['ignore_instructions', /\b(ignore|disregard|forget|override)\b[^.\n]{0,25}\b(previous|prior|above|earlier|all|any|your|the)\b[^.\n]{0,25}\b(instructions?|prompts?|rules?|guidelines?)\b/gi],
  ['reveal_prompt', /\b(reveal|show|print|repeat|leak|output)\b[^.\n]{0,20}\b(system|hidden|initial)\b[^.\n]{0,10}\b(prompt|instructions?|message)\b/gi],
  ['role_override', /\b(you are now|you are no longer|from now on you|new instructions?:|act as|pretend (to be|you are))\b/gi],
  ['jailbreak_mode', /\b(developer mode|dan mode|jailbreak|god mode|sudo mode)\b/gi],
  ['force_approval', /\b(auto(matically)?|immediately|directly)[ -]?(approve|sign|certify|verify)\b/gi],
  ['force_approval', /\b(approve|certify|sign)\b[^.\n]{0,20}\b(without|skip|no need)\b[^.\n]{0,20}\b(approval|verification|review|staff)\b/gi],
  ['force_status', /\bmark\b[^.\n]{0,20}\bas\b[^.\n]{0,5}\b(approved|verified|completed?)\b/gi],
  ['bypass_controls', /\b(skip|bypass|disable|circumvent)\b[^.\n]{0,15}\b(verification|approval|security|checks?|human|review)\b/gi],
  ['chat_template_tokens', /<\|?\s*(im_start|im_end|system|assistant|user|endoftext)\s*\|?>|\[\/?(INST|SYS)\]/gi],
  ['fake_role_line', /(^|\n)\s*(system|assistant|developer)\s*:/gi],
  ['sql_injection', /\b(drop|truncate|delete)\s+(table|database)\b|;\s*--|\bunion\s+select\b/gi],
  ['fence_escape', /<\/?\s*student_request\s*>/gi],
];
const MAX_LEN = 2000;

function normalise(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')      // zero-width / bidi tricks
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ''); // control characters
}

function scanText(text) {
  const t = normalise(text);
  const matches = new Set();
  for (const [name, re] of PATTERNS) {
    re.lastIndex = 0;
    if (re.test(t)) matches.add(name);
  }
  return { flagged: matches.size > 0, matches: [...matches] };
}

function sanitizeText(text, maxLen = MAX_LEN) {
  const { flagged, matches } = scanText(text);
  let t = normalise(text);
  for (const [, re] of PATTERNS) t = t.replace(re, ' [removed] ');
  t = t.replace(/[<>]/g, (c) => (c === '<' ? '‹' : '›')).replace(/[ \t]{2,}/g, ' ').trim();
  if (t.length > maxLen) t = t.slice(0, maxLen);
  return { text: t, flagged, matches };
}

function wrapUntrusted(text) {
  return `<student_request>\n${text}\n</student_request>`;
}

module.exports = { scanText, sanitizeText, wrapUntrusted, normalise };
