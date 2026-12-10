module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS requester_id INTEGER REFERENCES users(user_id),
        ADD COLUMN IF NOT EXISTS provider_id INTEGER REFERENCES users(user_id)
    `);
    await queryInterface.sequelize.query(`
      ALTER TABLE reviews
        ADD COLUMN IF NOT EXISTS proposal_id INTEGER REFERENCES proposals(proposal_id)
    `);
    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS transactions_proposal_id_unique
      ON transactions(proposal_id)
    `);
    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS reviews_proposal_author_unique
      ON reviews(proposal_id, from_user_id)
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS transactions_proposal_id_unique'
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS reviews_proposal_author_unique'
    );
    await queryInterface.sequelize.query(`
      ALTER TABLE transactions
        DROP COLUMN IF EXISTS requester_id,
        DROP COLUMN IF EXISTS provider_id
    `);
    await queryInterface.sequelize.query(
      'ALTER TABLE reviews DROP COLUMN IF EXISTS proposal_id'
    );
  },
};
