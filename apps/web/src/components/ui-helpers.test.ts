import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ERROR_TITLE, resolveErrorTitle } from './ui-helpers';

test('resolveErrorTitle rejects empty or generic "Something went wrong" headings', () => {
  assert.equal(resolveErrorTitle(), DEFAULT_ERROR_TITLE);
  assert.equal(resolveErrorTitle('   '), DEFAULT_ERROR_TITLE);
  assert.equal(resolveErrorTitle('Something went wrong'), DEFAULT_ERROR_TITLE);
  assert.equal(resolveErrorTitle('something went wrong.'), DEFAULT_ERROR_TITLE);
  assert.equal(resolveErrorTitle('Unable to load stores'), 'Unable to load stores');
});
