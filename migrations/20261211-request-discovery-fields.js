module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE requests
        ADD COLUMN IF NOT EXISTS reference_url TEXT,
        ADD COLUMN IF NOT EXISTS quantity INTEGER,
        ADD COLUMN IF NOT EXISTS condition TEXT,
        ADD COLUMN IF NOT EXISTS delivery_method TEXT,
        ADD COLUMN IF NOT EXISTS needed_by DATE
    `);

    await queryInterface.sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'requests_quantity_positive'
            AND conrelid = 'public.requests'::regclass
        ) THEN
          ALTER TABLE requests
            ADD CONSTRAINT requests_quantity_positive
            CHECK (quantity IS NULL OR quantity > 0);
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'requests_condition_valid'
            AND conrelid = 'public.requests'::regclass
        ) THEN
          ALTER TABLE requests
            ADD CONSTRAINT requests_condition_valid
            CHECK (
              condition IS NULL
              OR condition IN ('new', 'used', 'refurbished', 'not_applicable')
            );
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'requests_delivery_method_valid'
            AND conrelid = 'public.requests'::regclass
        ) THEN
          ALTER TABLE requests
            ADD CONSTRAINT requests_delivery_method_valid
            CHECK (
              delivery_method IS NULL
              OR delivery_method IN ('pickup', 'shipping', 'remote', 'flexible')
            );
        END IF;
      END;
      $$;
    `);

    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS requests_open_needed_by_idx
      ON requests(needed_by)
      WHERE status = 'open' AND needed_by IS NOT NULL
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS requests_open_needed_by_idx'
    );
    await queryInterface.sequelize.query(`
      ALTER TABLE requests
        DROP CONSTRAINT IF EXISTS requests_quantity_positive,
        DROP CONSTRAINT IF EXISTS requests_condition_valid,
        DROP CONSTRAINT IF EXISTS requests_delivery_method_valid,
        DROP COLUMN IF EXISTS reference_url,
        DROP COLUMN IF EXISTS quantity,
        DROP COLUMN IF EXISTS condition,
        DROP COLUMN IF EXISTS delivery_method,
        DROP COLUMN IF EXISTS needed_by
    `);
  },
};
