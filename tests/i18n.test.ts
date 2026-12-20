// SPDX-License-Identifier: GPL-3.0-or-later
// Mọi câu t('...') trong giao diện phải có bản tiếng Anh.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../packages/shared/src/i18n/en.ts';

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : /\.tsx?$/.test(d.name) ? [p] : [];
  });
}

const unescape = (s: string) => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));

describe('i18n', () => {
  it('has an English translation for every t() string in the web app', () => {
    const missing = new Set<string>();
    for (const f of files(path.resolve(__dirname, '../apps/web/src'))) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) {
        const key = unescape(m[1]!);
        if (!(key in EN)) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });
});

describe('i18n leftovers', () => {
  it('every dictionary entry is used somewhere in the code (no leftovers from the template app)', () => {
    // Khóa phải xuất hiện dạng chuỗi trong mã nguồn (t('...'), bảng nhãn, thông báo lỗi máy chủ)
    const dict = path.resolve(__dirname, '../packages/shared/src/i18n/en.ts');
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
        const p = path.join(dir, d.name);
        if (d.isDirectory()) return d.name === 'node_modules' || d.name === 'dist' ? [] : walk(p);
        return /\.(tsx?|txt)$/.test(d.name) ? [p] : [];
      });
    const src = [path.resolve(__dirname, '../apps'), path.resolve(__dirname, '../packages')]
      .flatMap((d) => walk(d))
      .filter((f) => f !== dict)
      .map((f) => fs.readFileSync(f, 'utf8'))
      .join('\n');
    const quoted = (k: string) => [`'${k.replace(/'/g, "\\'")}'`, `"${k}"`, `\`${k}\``].some((q) => src.includes(q));
    // Mẫu có tham số {x} khớp lỗi máy chủ viết bằng chuỗi `...${x}...` (tham số thay bằng biểu thức ${...})
    const esc = (t: string) => t.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
    const template = (k: string) =>
      k.includes('{') && new RegExp(k.split(/\{\w+\}/).map(esc).join('\\$\\{[^`]*?\\}')).test(src);
    expect(Object.keys(EN).filter((k) => !quoted(k) && !template(k))).toEqual([]);
  });
});
