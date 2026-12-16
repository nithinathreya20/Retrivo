/**
 * Measures how MongoDB executes the Browse queries under different index sets.
 * Development tool only: it starts a throwaway in-memory MongoDB, never the
 * database in .env.
 *
 *   npm run db:explain -w server            # 5,000 listings
 *   npm run db:explain -w server -- 20000   # another size
 *
 * For each query it prints the index used, whether MongoDB had to sort in
 * memory, how many index keys and documents it read to return one page, and
 * how many documents the total count (all matches, no page) had to read.
 * The results behind the index decisions are in docs/ARCHITECTURE.md §4.2.
 */
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { CATEGORIES } from '../src/config/referenceData.js';
import { Listing } from '../src/models/Listing.js';
import { buildBrowseQuery } from '../src/services/listing.service.js';

const COUNT = Number(process.argv[2] ?? 5000);
const PAGE_SIZE = 12;

const INDEX_SETS = {
  'no secondary indexes': [],
  'earlier index': [{ status: 1, type: 1, category: 1, createdAt: -1 }],
  'previous indexes': [
    { status: 1, createdAt: -1, _id: -1 },
    { status: 1, type: 1, createdAt: -1, _id: -1 },
    { status: 1, category: 1, createdAt: -1, _id: -1 },
  ],
  'current schema': Listing.schema
    .indexes()
    .map(([keys]) => keys)
    .filter((keys) => !('createdBy' in keys)),
};

const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000);

const QUERIES = {
  'default (Open, newest)': {},
  'type=FOUND': { type: 'FOUND' },
  'category=Electronics': { category: 'Electronics' },
  'type + category': { type: 'LOST', category: 'Keys' },
  'status=RECOVERED, oldest': { status: 'RECOVERED', sort: 'oldest' },
  'location~library': { location: 'library' },
  'q=bottle': { q: 'bottle' },
  'date range (30 days)': { from: day(100), to: day(130) },
  'page 20 (deep skip)': { page: 20 },
};

function randomListings(n, owner) {
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const statuses = [
    'OPEN',
    'OPEN',
    'OPEN',
    'OPEN',
    'OPEN',
    'OPEN',
    'CLAIMED',
    'RECOVERED',
    'CLOSED',
  ];
  const places = ['Main library', 'Sports complex', 'Cafeteria', 'Hostel A', 'Lab block'];
  const things = ['bottle', 'backpack', 'phone', 'keys', 'umbrella', 'wallet', 'laptop', 'jacket'];
  return Array.from({ length: n }, (_, i) => {
    const thing = pick(things);
    const offset = Math.floor(Math.random() * 365);
    return {
      type: pick(['LOST', 'FOUND']),
      title: `${pick(['Black', 'Blue', 'Red', 'Grey'])} ${thing}`,
      description: `A ${thing} reported in the demo data set, number ${i}`,
      category: pick(CATEGORIES),
      location: pick(places),
      eventDate: day(offset),
      privateDetails: 'private',
      status: pick(statuses),
      createdBy: owner,
      creatorSuspended: false,
      createdAt: new Date(day(offset).getTime() + i),
      updatedAt: new Date(),
    };
  });
}

/** The parts of an explain() result that matter for these decisions. */
function summarize(explain) {
  const stages = [];
  let indexName = null;
  (function walk(stage) {
    if (!stage) return;
    stages.push(stage.stage);
    if (stage.indexName) indexName = stage.indexName;
    walk(stage.inputStage);
    (stage.inputStages ?? []).forEach(walk);
  })(explain.queryPlanner.winningPlan.queryPlan ?? explain.queryPlanner.winningPlan);
  const stats = explain.executionStats;
  return {
    index: indexName ?? 'COLLSCAN',
    inMemorySort: stages.includes('SORT') ? 'yes' : 'no',
    keysRead: stats.totalKeysExamined,
    docsRead: stats.totalDocsExamined,
    returned: stats.nReturned,
  };
}

/**
 * Documents read by the total count. countDocuments() runs this same
 * $match + $group pipeline; it can skip fetching only when every condition can
 * be checked from the index keys.
 */
async function countDocsRead(filter) {
  const explain = await Listing.aggregate([
    { $match: filter },
    { $group: { _id: 1, n: { $sum: 1 } } },
  ]).explain('executionStats');
  let docs = 0;
  (function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (typeof node.totalDocsExamined === 'number') docs = Math.max(docs, node.totalDocsExamined);
    if (typeof node.docsExamined === 'number') docs = Math.max(docs, node.docsExamined);
    Object.values(node).forEach(walk);
  })(explain);
  return docs;
}

async function main() {
  const server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri('explain'), { autoIndex: false });
  try {
    await Listing.collection.insertMany(randomListings(COUNT, new mongoose.Types.ObjectId()));
    console.log(`${COUNT} listings, page size ${PAGE_SIZE}\n`);

    for (const [setName, indexes] of Object.entries(INDEX_SETS)) {
      await Listing.collection.dropIndexes();
      for (const keys of indexes) await Listing.collection.createIndex(keys);
      console.log(`## ${setName}: ${JSON.stringify(indexes)}`);
      const rows = {};
      for (const [name, params] of Object.entries(QUERIES)) {
        const { filter, sort } = buildBrowseQuery({ status: 'OPEN', sort: 'newest', ...params });
        const page = params.page ?? 1;
        const explain = await Listing.find(filter)
          .sort(sort)
          .skip((page - 1) * PAGE_SIZE)
          .limit(PAGE_SIZE)
          .explain('executionStats');
        rows[name] = { ...summarize(explain), countDocsRead: await countDocsRead(filter) };
      }
      console.table(rows);
    }
  } finally {
    await mongoose.disconnect();
    await server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
