import mongoose from 'mongoose';

mongoose.set('strictQuery', true); // NFR-S8: ignore filter keys not in the schema

/**
 * Claim approval, closing and removal run in transactions (NFR-D1), and MongoDB
 * only supports transactions on a replica set. A standalone local `mongod`
 * connects fine but would fail on the first approval, so refuse to start instead.
 * `hello` is the result of the `{ hello: 1 }` admin command.
 */
export function assertReplicaSet(hello) {
  if (!hello?.setName) {
    throw new Error(
      'MongoDB is running as a standalone server, but Retrivo needs a replica set for ' +
        'transactions. Start mongod with --replSet rs0, run rs.initiate() once, and use ' +
        'mongodb://127.0.0.1:27017/retrivo?directConnection=true (see README "Local MongoDB").',
    );
  }
}

export async function connectDB(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  try {
    assertReplicaSet(await mongoose.connection.db.admin().command({ hello: 1 }));
  } catch (err) {
    await mongoose.disconnect();
    throw err;
  }
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

/**
 * Waits until every model's indexes exist, and fails if one can't be built
 * (for example a unique index over data that already has duplicates). Without
 * this, Mongoose builds indexes in the background and a failure is silent, so
 * the server could run without the unique indexes it relies on (Code0 CL-1).
 */
export async function ensureIndexes(models = Object.values(mongoose.models)) {
  for (const model of models) {
    try {
      await model.init();
      await model.createIndexes();
    } catch (err) {
      throw new Error(`Could not build the indexes for ${model.modelName}: ${err.message}`, {
        cause: err,
      });
    }
  }
}
