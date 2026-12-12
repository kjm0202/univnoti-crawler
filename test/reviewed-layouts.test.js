import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage, SourceError } from '../src/parser.js';

const catalog = JSON.parse(readFileSync(new URL('../sources.json', import.meta.url)));
const fixture = (id) => readFileSync(new URL(`./fixtures/${id}.html`, import.meta.url), 'utf8');
const source = (id) => catalog.find((item) => item.id === id);

test('reviewed notice layouts return synthetic titles, dates and approved original links', () => {
  const reviewed = [
    'cku_academic', 'cufs_main', 'hannam_main', 'hsc_main', 'jesus_main', 'jwu_main', 'kyungmin_main',
    'mjc_main', 'silla_main', 'sungshin_main', 'tukorea_main', 'wat_main', 'wku_main',
  ];
  for (const id of reviewed) {
    const input = source(id);
    const { items } = parsePage(input, fixture(id));
    assert.equal(items.length, 1, id);
    const [notice] = items;
    assert.equal(notice.title, '모의 공지', id);
    assert.equal(notice.published_at, '2026-12-11', id);
    assert.equal(new URL(notice.original_url).hostname, new URL(input.url).hostname, id);
    assert.deepEqual(notice.channel_ids, [id], id);
  }
});

test('reviewed notice layouts reject other boards and modified script routes', () => {
  assert.throws(
    () => parsePage(source('jesus_main'), fixture('jesus_main').replace('menu=81&amp;mode=view', 'menu=11&amp;mode=view')),
    { name: SourceError.name, message: 'bad_detail_url' }
  );
  assert.throws(
    () => parsePage(source('wat_main'), fixture('wat_main').replace('javascript:onView', 'javascript:unknown')),
    { name: SourceError.name, message: 'missing_link' }
  );
});

test('Kyungmin keeps the day when the site localizes the weekday', () => {
  const id = 'kyungmin_main';
  for (const weekday of ['금요일', 'Fri']) {
    const { items } = parsePage(source(id), fixture(id).replace('(금)', `(${weekday})`));
    assert.equal(items[0].published_at, '2026-12-11');
  }
});
