/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cn, fold, splitList, toCsv } from './utils'

test('CSV quotes separators and disarms formulas', () => {
  const text = toCsv([['Tên', 'Giá'], ['Bình 500 ml, "xanh"', 189000], ['=HYPERLINK("x")', null]])
  assert.ok(text.startsWith('\ufeffTên,Giá\r\n'))
  assert.ok(text.includes('"Bình 500 ml, ""xanh""",189000'))
  assert.ok(!/(^|\n)"?=/.test(text))
})

test('search ignores Vietnamese accents and case', () => {
  assert.equal(fold('Đèn bàn Chống Cận'), 'den ban chong can')
  assert.ok(fold('Mở hộp máy xay').includes(fold('MAY XAY')))
})

test('custom font sizes and colours do not cancel each other', () => {
  assert.equal(cn('text-support text-muted', 'text-ink'), 'text-support text-ink')
  assert.equal(cn('text-support', 'text-micro'), 'text-micro')
})

test('lists drop blanks', () => assert.deepEqual(splitList('a, ,b\n'), ['a', 'b']))
