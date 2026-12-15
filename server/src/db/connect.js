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
