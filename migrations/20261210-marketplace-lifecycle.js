module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE reviews
        ADD COLUMN IF NOT EXISTS proposal_id INTEGER REFERENCES proposals(proposal_id)
    `);
    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS reviews_proposal_author_unique
      ON reviews(proposal_id, from_user_id)
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS reviews_proposal_author_unique'
    );
  },
};
