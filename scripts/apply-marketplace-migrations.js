require('dotenv').config();

const { QueryTypes, Sequelize } = require('sequelize');
const marketplaceLifecycleMigration = require('../migrations/20261210-marketplace-lifecycle');
const marketplacePaymentsMigration = require('../migrations/20261211-marketplace-payments');
const requestDiscoveryFieldsMigration = require('../migrations/20261211-request-discovery-fields');

const databaseUrl = process.env.DATABASE_DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_DATABASE_URL is required to apply marketplace migrations.');
}

const sequelize = new Sequelize(databaseUrl, {
  dialect: 'postgres',
  logging: false,
  dialectOptions: {
    ssl: {
      require: true,
      rejectUnauthorized: false,
    },
  },
});

async function verifyExistingApplicationSchema() {
  const rows = await sequelize.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name IN (
         'users', 'requests', 'proposals', 'transactions', 'reviews'
       )`,
    { type: QueryTypes.SELECT }
  );
  const existingTables = new Set(rows.map((row) => row.table_name));
  const requiredTables = [
    'users',
    'requests',
    'proposals',
    'transactions',
    'reviews',
  ];
  const missingTables = requiredTables.filter(
    (tableName) => !existingTables.has(tableName)
  );

  if (missingTables.length) {
    throw new Error(
      `Marketplace migrations require the existing lowercase application tables: ${missingTables.join(', ')}.`
    );
  }
}

async function main() {
  const checkOnly = process.argv.includes('--check');
  const unexpectedArguments = process.argv
    .slice(2)
    .filter((argument) => argument !== '--check');
  if (unexpectedArguments.length) {
    throw new Error(`Unsupported arguments: ${unexpectedArguments.join(', ')}`);
  }

  try {
    await sequelize.authenticate();
    await verifyExistingApplicationSchema();
    if (checkOnly) {
      console.log('Preflight passed. No database changes were made.');
      return;
    }

    const queryInterface = sequelize.getQueryInterface();
    await marketplaceLifecycleMigration.up(queryInterface, Sequelize);
    await marketplacePaymentsMigration.up(queryInterface, Sequelize);
    await requestDiscoveryFieldsMigration.up(queryInterface, Sequelize);
    console.log('Marketplace lifecycle, payment, and request migrations applied.');
  } finally {
    await sequelize.close();
  }
}

main().catch((error) => {
  console.error('Marketplace migration command failed:', error);
  process.exitCode = 1;
});
