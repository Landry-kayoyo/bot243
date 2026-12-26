export type TokenKind = 'plain' | 'comment' | 'string' | 'keyword' | 'number' | 'decorator' | 'type' | 'key';

export interface CodeToken {
  kind: TokenKind;
  text: string;
}

const PY_KEYWORDS = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
  'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global', 'if', 'import',
  'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'True',
  'try', 'while', 'with', 'yield', 'self', 'cls',
]);

const JS_KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for',
  'from', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface', 'let',
  'new', 'null', 'of', 'package', 'private', 'protected', 'public', 'readonly', 'return',
  'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined',
  'var', 'void', 'while', 'with', 'yield',
]);

const GO_KEYWORDS = new Set([
  'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough',
  'false', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'nil', 'package',
  'range', 'return', 'select', 'struct', 'switch', 'true', 'type', 'var',
]);

const RUST_KEYWORDS = new Set([
  'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else', 'enum',
  'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move',
  'mut', 'pub', 'ref', 'return', 'Self', 'self', 'static', 'struct', 'super', 'trait', 'true',
  'type', 'unsafe', 'use', 'where', 'while', 'Some', 'None', 'Ok', 'Err',
]);

const SH_KEYWORDS = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'do', 'done', 'case', 'esac', 'in',
  'function', 'return', 'export', 'local', 'readonly', 'set', 'unset', 'echo', 'exit', 'true',
  'false', 'sudo', 'apt', 'pip', 'git', 'docker', 'cd', 'ls', 'cat', 'grep', 'curl', 'chmod',
]);

const C_KEYWORDS = new Set([
  'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double', 'else',
  'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long', 'namespace', 'new',
  'NULL', 'nullptr', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch',
  'template', 'this', 'true', 'false', 'typedef', 'typename', 'union', 'unsigned', 'using',
  'virtual', 'void', 'volatile', 'while', 'include', 'define',
]);

export function detectLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() ?? lower;
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'shell';
  if (base === 'makefile') return 'shell';
  const ext = base.includes('.') ? base.split('.').pop() ?? '' : '';
  switch (ext) {
    case 'py':
    case 'pyw':
      return 'python';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
    case 'ts':
    case 'tsx':
      return 'js';
    case 'go':
      return 'go';
    case 'rs':
      return 'rust';
    case 'c':
    case 'h':
    case 'cpp':
    case 'hpp':
    case 'cc':
      return 'c';
    case 'sh':
    case 'bash':
    case 'zsh':
    case 'ps1':
    case 'yml':
    case 'yaml':
    case 'toml':
    case 'env':
    case 'ini':
      return 'shell';
    case 'json':
    case 'jsonc':
      return 'json';
    default:
      return 'plain';
  }
}

function getKeywords(lang: string): Set<string> | null {
  switch (lang) {
    case 'python':
      return PY_KEYWORDS;
    case 'js':
      return JS_KEYWORDS;
    case 'go':
      return GO_KEYWORDS;
    case 'rust':
      return RUST_KEYWORDS;
    case 'c':
      return C_KEYWORDS;
    case 'shell':
      return SH_KEYWORDS;
    default:
      return null;
  }
}

function hasHashComments(lang: string) {
  return lang === 'python' || lang === 'shell';
}

function hasSlashComments(lang: string) {
  return lang === 'js' || lang === 'go' || lang === 'rust' || lang === 'c';
}

export function tokenizeCode(source: string, filePath: string): CodeToken[][] {
  const lang = detectLanguage(filePath);
  const keywords = getKeywords(lang);
  const lines = source.replace(/\r\n/g, '\n').split('\n');

  if (lang === 'plain') {
    return lines.map((line) => [{ kind: 'plain', text: line }]);
  }

  const result: CodeToken[][] = [];
  let inBlockComment = false;
  let inTripleQuote: string | null = null;

  for (const line of lines) {
    const tokens: CodeToken[] = [];
    let i = 0;
    const len = line.length;

    const push = (kind: TokenKind, text: string) => {
      if (!text) return;
      const last = tokens[tokens.length - 1];
      if (last && last.kind === kind) {
        last.text += text;
      } else {
        tokens.push({ kind, text });
      }
    };

    while (i < len) {
      // Multi-line Python triple-quoted string continuation
      if (inTripleQuote) {
        const end = line.indexOf(inTripleQuote, i);
        if (end === -1) {
          push('string', line.slice(i));
          i = len;
        } else {
          push('string', line.slice(i, end + 3));
          i = end + 3;
          inTripleQuote = null;
        }
        continue;
      }

      // Multi-line /* ... */ comment continuation
      if (inBlockComment) {
        const end = line.indexOf('*/', i);
        if (end === -1) {
          push('comment', line.slice(i));
          i = len;
        } else {
          push('comment', line.slice(i, end + 2));
          i = end + 2;
          inBlockComment = false;
        }
        continue;
      }

      const ch = line[i]!;
      const next = line[i + 1] ?? '';

      // Python triple quotes
      if (lang === 'python' && (line.startsWith('"""', i) || line.startsWith("'''", i))) {
        const quote = line.slice(i, i + 3);
        const end = line.indexOf(quote, i + 3);
        if (end === -1) {
          push('string', line.slice(i));
          inTripleQuote = quote;
          i = len;
        } else {
          push('string', line.slice(i, end + 3));
          i = end + 3;
        }
        continue;
      }

      // Single-line comments
      if (hasHashComments(lang) && ch === '#') {
        push('comment', line.slice(i));
        break;
      }
      if (hasSlashComments(lang) && ch === '/' && next === '/') {
        push('comment', line.slice(i));
        break;
      }

      // Block comment start
      if (hasSlashComments(lang) && ch === '/' && next === '*') {
        const end = line.indexOf('*/', i + 2);
        if (end === -1) {
          push('comment', line.slice(i));
          inBlockComment = true;
          i = len;
        } else {
          push('comment', line.slice(i, end + 2));
          i = end + 2;
        }
        continue;
      }

      // Python / JS decorators
      if ((lang === 'python' || lang === 'js') && ch === '@' && /[A-Za-z_]/.test(next)) {
        let j = i + 1;
        while (j < len && /[\w.]/.test(line[j]!)) j++;
        push('decorator', line.slice(i, j));
        i = j;
        continue;
      }

      // Strings ("..." or '...' or `...`)
      if (ch === '"' || ch === "'" || (lang === 'js' && ch === '`')) {
        let j = i + 1;
        while (j < len) {
          if (line[j] === '\\') {
            j += 2;
            continue;
          }
          if (line[j] === ch) {
            j++;
            break;
          }
          j++;
        }
        const raw = line.slice(i, j);
        // JSON key highlight when followed by ':'
        if (lang === 'json' && /^\s*:/.test(line.slice(j))) {
          push('key', raw);
        } else {
          push('string', raw);
        }
        i = j;
        continue;
      }

      // Numbers
      if (/\d/.test(ch) && (i === 0 || !/[A-Za-z_$]/.test(line[i - 1]!))) {
        let j = i + 1;
        while (j < len && /[\d._xXa-fA-F]/.test(line[j]!)) j++;
        push('number', line.slice(i, j));
        i = j;
        continue;
      }

      // Identifiers / keywords / PascalCase types
      if (/[A-Za-z_$]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[\w$]/.test(line[j]!)) j++;
        const word = line.slice(i, j);
        if (lang === 'json' && (word === 'true' || word === 'false' || word === 'null')) {
          push('keyword', word);
        } else if (keywords?.has(word)) {
          push('keyword', word);
        } else if (/^[A-Z][a-zA-Z0-9]*$/.test(word) && word.length > 1) {
          push('type', word);
        } else {
          push('plain', word);
        }
        i = j;
        continue;
      }

      push('plain', ch);
      i++;
    }

    result.push(tokens.length ? tokens : [{ kind: 'plain', text: '' }]);
  }

  return result;
}
