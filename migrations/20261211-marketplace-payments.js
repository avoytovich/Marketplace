module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE proposals
        ADD COLUMN IF NOT EXISTS delivery_days INTEGER,
        ADD COLUMN IF NOT EXISTS provider_terms_version TEXT,
        ADD COLUMN IF NOT EXISTS provider_terms_accepted_at TIMESTAMPTZ
    `);

    await queryInterface.sequelize.query(`
      ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS funding_status TEXT NOT NULL DEFAULT 'legacy',
        ADD COLUMN IF NOT EXISTS work_status TEXT NOT NULL DEFAULT 'not_started',
        ADD COLUMN IF NOT EXISTS currency CHAR(3) NOT NULL DEFAULT 'PLN',
        ADD COLUMN IF NOT EXISTS commission_rate_bps INTEGER,
        ADD COLUMN IF NOT EXISTS commission_amount NUMERIC(10, 2),
        ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10, 2),
        ADD COLUMN IF NOT EXISTS delivery_days INTEGER,
        ADD COLUMN IF NOT EXISTS requester_terms_version TEXT,
        ADD COLUMN IF NOT EXISTS requester_terms_accepted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS psp_provider TEXT,
        ADD COLUMN IF NOT EXISTS psp_payment_reference TEXT,
        ADD COLUMN IF NOT EXISTS psp_capture_reference TEXT,
        ADD COLUMN IF NOT EXISTS payout_reference TEXT,
        ADD COLUMN IF NOT EXISTS refund_reference TEXT,
        ADD COLUMN IF NOT EXISTS work_started_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS delivery_deadline_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS review_deadline_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS settled_at TIMESTAMPTZ
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_provider_accounts (
        user_id INTEGER PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        provider_account_id TEXT NOT NULL,
        balance_account_id TEXT NOT NULL,
        transfer_instrument_id TEXT,
        onboarding_status TEXT NOT NULL DEFAULT 'pending',
        payouts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (provider, provider_account_id),
        UNIQUE (provider, balance_account_id)
      )
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_checkout_attempts (
        attempt_id BIGSERIAL PRIMARY KEY,
        request_id INTEGER NOT NULL REFERENCES requests(request_id),
        proposal_id INTEGER NOT NULL REFERENCES proposals(proposal_id),
        requester_id INTEGER NOT NULL REFERENCES users(user_id),
        status TEXT NOT NULL,
        currency CHAR(3) NOT NULL DEFAULT 'PLN',
        offer_amount NUMERIC(10, 2) NOT NULL,
        commission_rate_bps INTEGER NOT NULL,
        commission_amount NUMERIC(10, 2) NOT NULL,
        total_amount NUMERIC(10, 2) NOT NULL,
        requester_terms_version TEXT NOT NULL,
        requester_terms_accepted_at TIMESTAMPTZ NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        provider_payment_link_id TEXT UNIQUE,
        provider_reference TEXT UNIQUE,
        capture_psp_reference TEXT,
        checkout_url TEXT,
        refund_reference TEXT,
        error_code TEXT,
        refund_attempt_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryInterface.sequelize.query(`
      ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS checkout_attempt_id BIGINT
          REFERENCES payment_checkout_attempts(attempt_id)
    `);
    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS payment_checkout_one_active_per_request
      ON payment_checkout_attempts(request_id)
      WHERE status IN ('creating', 'pending')
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_events (
        provider TEXT NOT NULL,
        event_key TEXT NOT NULL,
        event_type TEXT NOT NULL,
        provider_reference TEXT,
        successful BOOLEAN NOT NULL,
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        processed_at TIMESTAMPTZ,
        processing_error TEXT,
        PRIMARY KEY (provider, event_key)
      )
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_operations (
        operation_id BIGSERIAL PRIMARY KEY,
        transaction_id INTEGER NOT NULL REFERENCES transactions(transaction_id),
        operation_type TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        provider_reference TEXT,
        error_code TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (transaction_id, operation_type)
      )
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_disputes (
        dispute_id BIGSERIAL PRIMARY KEY,
        transaction_id INTEGER NOT NULL UNIQUE REFERENCES transactions(transaction_id),
        status TEXT NOT NULL,
        opener_user_id INTEGER NOT NULL REFERENCES users(user_id),
        opener_reason TEXT NOT NULL,
        opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        respondent_user_id INTEGER NOT NULL REFERENCES users(user_id),
        respondent_response TEXT,
        responded_at TIMESTAMPTZ,
        response_deadline_at TIMESTAMPTZ NOT NULL,
        admin_user_id INTEGER REFERENCES users(user_id),
        admin_decision TEXT,
        admin_reason TEXT,
        decided_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_evidence (
        evidence_id BIGSERIAL PRIMARY KEY,
        dispute_id BIGINT NOT NULL REFERENCES payment_disputes(dispute_id) ON DELETE CASCADE,
        uploader_id INTEGER NOT NULL REFERENCES users(user_id),
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_data BYTEA NOT NULL,
        file_size INTEGER NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_notifications (
        notification_id BIGSERIAL PRIMARY KEY,
        transaction_id INTEGER NOT NULL REFERENCES transactions(transaction_id),
        user_id INTEGER NOT NULL REFERENCES users(user_id),
        notification_type TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        read_at TIMESTAMPTZ,
        UNIQUE (transaction_id, user_id, notification_type)
      )
    `);

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS payment_audit_log (
        audit_id BIGSERIAL PRIMARY KEY,
        transaction_id INTEGER REFERENCES transactions(transaction_id),
        attempt_id BIGINT REFERENCES payment_checkout_attempts(attempt_id),
        actor_id INTEGER REFERENCES users(user_id),
        event_type TEXT NOT NULL,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'ALTER TABLE transactions DROP COLUMN IF EXISTS checkout_attempt_id'
    );
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS payment_audit_log');
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS payment_notifications');
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS payment_evidence');
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS payment_disputes');
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS payment_operations');
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS payment_events');
    await queryInterface.sequelize.query(
      'DROP TABLE IF EXISTS payment_checkout_attempts'
    );
    await queryInterface.sequelize.query(
      'DROP TABLE IF EXISTS payment_provider_accounts'
    );
    await queryInterface.sequelize.query(`
      ALTER TABLE transactions
        DROP COLUMN IF EXISTS funding_status,
        DROP COLUMN IF EXISTS work_status,
        DROP COLUMN IF EXISTS currency,
        DROP COLUMN IF EXISTS commission_rate_bps,
        DROP COLUMN IF EXISTS commission_amount,
        DROP COLUMN IF EXISTS total_amount,
        DROP COLUMN IF EXISTS delivery_days,
        DROP COLUMN IF EXISTS requester_terms_version,
        DROP COLUMN IF EXISTS requester_terms_accepted_at,
        DROP COLUMN IF EXISTS psp_provider,
        DROP COLUMN IF EXISTS psp_payment_reference,
        DROP COLUMN IF EXISTS psp_capture_reference,
        DROP COLUMN IF EXISTS payout_reference,
        DROP COLUMN IF EXISTS refund_reference,
        DROP COLUMN IF EXISTS work_started_at,
        DROP COLUMN IF EXISTS delivered_at,
        DROP COLUMN IF EXISTS delivery_deadline_at,
        DROP COLUMN IF EXISTS review_deadline_at,
        DROP COLUMN IF EXISTS settled_at
    `);
    await queryInterface.sequelize.query(`
      ALTER TABLE proposals
        DROP COLUMN IF EXISTS delivery_days,
        DROP COLUMN IF EXISTS provider_terms_version,
        DROP COLUMN IF EXISTS provider_terms_accepted_at
    `);
  },
};
