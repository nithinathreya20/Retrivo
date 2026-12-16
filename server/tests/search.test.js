import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Listing } from '../src/models/Listing.js';
import { buildBrowseQuery } from '../src/services/listing.service.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/authCookie.js';
import { useTestDatabase } from './support/db.js';
import { testConfig } from './helpers.js';

/**
 * Search and discovery (FR-20 to FR-25) against a real MongoDB: every test
 * runs the actual query through GET /api/listings on a fixed data set.
 */
useTestDatabase();

const config = testConfig();
const app = createApp(config);

const SECRET = 'Engraved initials QZX under the strap';
const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 1);
const date = (iso) => new Date(`${iso}T00:00:00.000Z`);

// createdAt sets the newest-first order: higher n = newer.
const FIXTURES = [
  {
    n: 1,
    type: 'FOUND',
    title: 'Black backpack',
    description: 'Laptop sleeve inside, zip is broken',
    category: 'Bags',
    location: 'Main library, 2nd floor',
    eventDate: '2026-11-01',
  },
  {
    n: 2,
    type: 'LOST',
    title: 'Blue water bottle',
    description: 'Steel BOTTLE with a dent at the bottom',
    category: 'Water Bottles',
    location: 'Sports complex',
    eventDate: '2026-11-10',
  },
  {
    n: 3,
    type: 'FOUND',
    title: 'Calculator',
    description: 'Scientific calculator, found near the water cooler',
    category: 'Electronics',
    location: 'Main Library entrance',
    eventDate: '2026-11-20',
  },
  {
    n: 4,
    type: 'LOST',
    title: 'Umbrella',
    description: 'Red folding umbrella',
    category: 'Accessories',
    location: 'Cafeteria',
    eventDate: '2026-12-01',
    status: 'CLAIMED',
  },
  {
    n: 5,
    type: 'FOUND',
    title: 'Keys',
    description: 'Bunch of keys with a bottle opener',
    category: 'Keys',
    location: 'Hostel A',
    eventDate: '2026-12-05',
    status: 'RECOVERED',
  },
  // Never in Browse: closed, and open but from a suspended creator (R-11).
  {
    n: 6,
    type: 'FOUND',
    title: 'Water bottle (closed)',
    description: 'Closed listing about a bottle',
    category: 'Water Bottles',
    location: 'Main library',
    eventDate: '2026-11-15',
    status: 'CLOSED',
  },
  {
    n: 7,
    type: 'FOUND',
    title: 'Water bottle (suspended)',
    description: 'Listing from a suspended user about a bottle',
    category: 'Water Bottles',
    location: 'Main library',
    eventDate: '2026-11-15',
    creatorSuspended: true,
  },
];

let cookie;
let ids;

beforeEach(async () => {
  const owner = await User.create({
    name: 'Owner',
    email: 'owner@example.edu',
    passwordHash: 'not-a-real-hash',
  });
  const viewer = await User.create({
    name: 'Viewer',
    email: 'viewer@example.edu',
    passwordHash: 'not-a-real-hash',
  });
  cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(viewer._id, config)}`;

  // Inserted directly so createdAt (the sort key) is fixed per listing.
  const docs = FIXTURES.map(
    ({ n, eventDate, status = 'OPEN', creatorSuspended = false, ...rest }) => ({
      _id: new mongoose.Types.ObjectId(),
      ...rest,
      eventDate: date(eventDate),
      status,
      creatorSuspended,
      privateDetails: rest.type === 'FOUND' ? SECRET : undefined,
      createdBy: owner._id,
      createdAt: new Date(T0 + n * HOUR),
      updatedAt: new Date(T0 + n * HOUR),
    }),
  );
  await Listing.collection.insertMany(docs);
  ids = Object.fromEntries(FIXTURES.map(({ n }, i) => [n, docs[i]._id.toString()]));
});

async function browse(query = '') {
  const res = await request(app).get(`/api/listings${query}`).set('Cookie', cookie);
  expectNoPrivateData(res.body);
  return res;
}

/** Listing numbers (FIXTURES n) of a successful browse, in response order. */
async function found(query) {
  const res = await browse(query);
  expect(res.status).toBe(200);
  const byId = Object.fromEntries(Object.entries(ids).map(([n, id]) => [id, Number(n)]));
  return res.body.data.items.map((item) => byId[item.id]);
}

function expectNoPrivateData(body) {
  const json = JSON.stringify(body);
  expect(json).not.toContain(SECRET);
  expect(json).not.toContain('privateDetails');
  expect(json).not.toContain('createdBy');
  expect(json).not.toContain('creatorSuspended');
}

describe('keyword search (q, FR-21)', () => {
  it('matches the title', async () => {
    expect(await found('?q=backpack')).toEqual([1]);
  });

  it('matches the description', async () => {
    expect(await found('?q=laptop%20sleeve')).toEqual([1]);
    expect(await found('?q=opener&status=RECOVERED')).toEqual([5]);
  });

  it('matches the location too (A13)', async () => {
    expect(await found('?q=library')).toEqual([3, 1]);
  });

  it('is case-insensitive and matches part of a word', async () => {
    expect(await found('?q=BOTTLE')).toEqual([2]);
    expect(await found('?q=bOtT')).toEqual([2]);
    expect(await found('?q=calc')).toEqual([3]);
  });

  it('matches any of the fields: title of one listing, description of another', async () => {
    expect(await found('?q=water')).toEqual([3, 2]);
  });

  it('matches several words in any order, not necessarily next to each other (SD-1)', async () => {
    expect(await found('?q=blue%20bottle')).toEqual([2]);
    expect(await found('?q=bottle%20blue')).toEqual([2]);
    expect(await found('?q=%20blue%20%20%20bottle%20')).toEqual([2]);
  });

  it('lets each word match a different field of the same listing', async () => {
    expect(await found('?q=calculator%20library')).toEqual([3]); // title + location
    expect(await found('?q=steel%20sports')).toEqual([2]); // description + location
  });

  it('requires every word to match, so extra words narrow the results', async () => {
    expect(await found('?q=water')).toEqual([3, 2]);
    expect(await found('?q=water%20steel')).toEqual([2]);
    expect(await found('?q=blue%20calculator')).toEqual([]);
  });

  it('escapes regex characters in each word', async () => {
    expect(await found('?q=bottle%20.*')).toEqual([]);
    expect(await found('?q=(%20bottle')).toEqual([]);
  });

  it('treats an empty or whitespace-only q as no search', async () => {
    expect(await found('?q=')).toEqual([3, 2, 1]);
    expect(await found('?q=%20%20')).toEqual([3, 2, 1]);
  });

  it('never matches private details', async () => {
    const res = await browse('?q=QZX');
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.total).toBe(0);
  });

  it('returns an empty page with zero totals when nothing matches', async () => {
    const res = await browse('?q=nothing-like-this');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      items: [],
      page: 1,
      limit: 12,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });
});

describe('filters (FR-22, FR-24)', () => {
  it('filters by LOST or FOUND', async () => {
    expect(await found('?type=LOST')).toEqual([2]);
    expect(await found('?type=FOUND')).toEqual([3, 1]);
  });

  it('filters by category', async () => {
    expect(await found('?category=Electronics')).toEqual([3]);
    expect(await found('?category=Water%20Bottles')).toEqual([2]);
  });

  it('filters by location, partial and case-insensitive', async () => {
    expect(await found('?location=main%20LIBRARY')).toEqual([3, 1]);
    expect(await found('?location=sports')).toEqual([2]);
  });

  it('shows OPEN by default and CLAIMED or RECOVERED on request', async () => {
    expect(await found('')).toEqual([3, 2, 1]);
    expect(await found('?status=CLAIMED')).toEqual([4]);
    expect(await found('?status=RECOVERED')).toEqual([5]);
  });

  it('filters by event date, both ends inclusive', async () => {
    expect(await found('?from=2026-11-10&to=2026-11-20')).toEqual([3, 2]);
    expect(await found('?from=2026-11-15')).toEqual([3]);
    expect(await found('?to=2026-11-01')).toEqual([1]);
    expect(await found('?from=2026-11-01&to=2026-11-01')).toEqual([1]);
  });

  it('combines search and every filter instead of one replacing another', async () => {
    expect(await found('?q=water&type=FOUND')).toEqual([3]);
    expect(await found('?q=water&category=Water%20Bottles')).toEqual([2]);
    expect(await found('?q=library&type=FOUND&category=Electronics')).toEqual([3]);
    expect(await found('?q=library&from=2026-11-05')).toEqual([3]);
    expect(await found('?location=library&type=LOST')).toEqual([]);
    expect(await found('?q=umbrella')).toEqual([]); // CLAIMED, not in the default OPEN view
    expect(await found('?q=umbrella&status=CLAIMED&type=LOST&category=Accessories')).toEqual([4]);
  });
});

describe('sorting (FR-23)', () => {
  it('sorts newest first by default and oldest first on request', async () => {
    expect(await found('')).toEqual([3, 2, 1]);
    expect(await found('?sort=newest')).toEqual([3, 2, 1]);
    expect(await found('?sort=oldest')).toEqual([1, 2, 3]);
  });

  it('always adds _id as a tie-breaker in the same direction', () => {
    // The Browse indexes end in _id, so MongoDB would return this order anyway
    // when it uses them; the explicit tie-breaker keeps it true without them.
    expect(buildBrowseQuery({ status: 'OPEN', sort: 'newest' }).sort).toEqual({
      createdAt: -1,
      _id: -1,
    });
    expect(buildBrowseQuery({ status: 'OPEN', sort: 'oldest' }).sort).toEqual({
      createdAt: 1,
      _id: 1,
    });
  });

  it('keeps a stable order for equal createdAt, so pages never repeat or skip', async () => {
    const same = new Date(T0 + 100 * HOUR);
    await Listing.collection.updateMany({ status: 'OPEN' }, { $set: { createdAt: same } });

    for (const sort of ['newest', 'oldest']) {
      const pages = [];
      for (let page = 1; page <= 3; page += 1) {
        pages.push(...(await found(`?sort=${sort}&limit=1&page=${page}`)));
      }
      expect(pages.toSorted()).toEqual([1, 2, 3]);
      // _id breaks the tie, in the same direction as the sort.
      const expected = [...pages].sort((a, b) => ids[a].localeCompare(ids[b]));
      expect(pages).toEqual(sort === 'oldest' ? expected : expected.reverse());
    }
  });
});

describe('pagination', () => {
  it('returns page metadata', async () => {
    const first = await browse('?limit=2');
    expect(first.body.data).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });
    expect(first.body.data.items).toHaveLength(2);

    const second = await browse('?limit=2&page=2');
    expect(second.body.data).toMatchObject({
      page: 2,
      total: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    });
    expect(second.body.data.items).toHaveLength(1);
  });

  it('returns no items for a page past the end, with the real totals', async () => {
    const res = await browse('?limit=2&page=5');
    expect(res.body.data).toMatchObject({ items: [], page: 5, total: 3, totalPages: 2 });
    expect(res.body.data.hasNextPage).toBe(false);
  });

  it('caps limit at 50', async () => {
    const res = await browse('?limit=500');
    expect(res.status).toBe(200);
    expect(res.body.data.limit).toBe(50);
  });
});

describe('invalid query parameters', () => {
  it.each([
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=abc', 'page'],
    ['page=1.5', 'page'],
    ['page=10001', 'page'],
    ['limit=0', 'limit'],
    ['limit=abc', 'limit'],
    ['sort=popular', 'sort'],
    ['type=lost', 'type'],
    ['type=MISSING', 'type'],
    ['status=ACTIVE', 'status'],
    ['status=CLOSED', 'status'],
    ['status=REMOVED', 'status'],
    ['category=Pets', 'category'],
    ['from=2026-13-01', 'from'],
    ['from=yesterday', 'from'],
    ['to=2026-02-30', 'to'],
    ['from=2026-11-20&to=2026-11-10', 'to'],
    [`q=${'a'.repeat(101)}`, 'q'],
    [`location=${'a'.repeat(121)}`, 'location'],
  ])('rejects ?%s with 400 on the %s field', async (query, field) => {
    const res = await browse(`?${query}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details.fields)).toEqual([field]);
  });

  it('accepts a 100-character q', async () => {
    expect((await browse(`?q=${'a'.repeat(100)}`)).status).toBe(200);
  });
});
