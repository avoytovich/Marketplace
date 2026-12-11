import {
  Table,
  Column,
  Model,
  DataType,
  ForeignKey,
  BelongsTo,
} from "sequelize-typescript";

// Dynamically import Proposal and User models before using them
let Proposal: typeof import("./Proposals").default;
let User: typeof import("./Users").default;

const initializeModels = async () => {
  Proposal = (await import("./Proposals")).default;
  User = (await import("./Users")).default;
};

// Call initializeModels before using the Transaction model
initializeModels().catch((error) => {
  console.error("Error loading Proposal or User model", error);
});

@Table({ tableName: "TRANSACTIONS", timestamps: false })
export default class Transaction extends Model {
  @Column({ type: DataType.INTEGER, autoIncrement: true, primaryKey: true })
  declare transaction_id: number;

  // Use the dynamically imported Proposal model with typeof to get its type
  @ForeignKey(() => Proposal)
  @Column(DataType.INTEGER)
  declare proposal_id: number;

  @BelongsTo(() => Proposal, { foreignKey: "proposal_id", as: "proposal" })
  declare proposal: typeof Proposal;

  // Use the dynamically imported User model with typeof to get its type
  @ForeignKey(() => User)
  @Column(DataType.INTEGER)
  declare buyer_id: number;

  @BelongsTo(() => User, { foreignKey: "buyer_id", as: "buyer" })
  declare buyer: typeof User;

  @ForeignKey(() => User)
  @Column(DataType.INTEGER)
  declare seller_id: number;

  @BelongsTo(() => User, { foreignKey: "seller_id", as: "seller" })
  declare seller: typeof User;

  @Column({ type: DataType.DECIMAL(10, 2), allowNull: false }) // Ensures financial accuracy
  declare amount: string;

  @Column({ type: DataType.STRING, allowNull: false })
  declare payment_status: string;

  @Column({ type: DataType.STRING, allowNull: false, defaultValue: "legacy" })
  declare funding_status: string;

  @Column({ type: DataType.STRING, allowNull: false, defaultValue: "not_started" })
  declare work_status: string;

  @Column({ type: DataType.STRING(3), allowNull: false, defaultValue: "PLN" })
  declare currency: string;

  @Column(DataType.INTEGER)
  declare commission_rate_bps: number | null;

  @Column(DataType.DECIMAL(10, 2))
  declare commission_amount: string | null;

  @Column(DataType.DECIMAL(10, 2))
  declare total_amount: string | null;

  @Column(DataType.INTEGER)
  declare delivery_days: number | null;

  @Column(DataType.BIGINT)
  declare checkout_attempt_id: number | null;

  @Column(DataType.STRING)
  declare requester_terms_version: string | null;

  @Column(DataType.DATE)
  declare requester_terms_accepted_at: Date | null;

  @Column(DataType.STRING)
  declare psp_provider: string | null;

  @Column(DataType.STRING)
  declare psp_payment_reference: string | null;

  @Column(DataType.STRING)
  declare psp_capture_reference: string | null;

  @Column(DataType.STRING)
  declare payout_reference: string | null;

  @Column(DataType.STRING)
  declare refund_reference: string | null;

  @Column(DataType.DATE)
  declare work_started_at: Date | null;

  @Column(DataType.DATE)
  declare delivered_at: Date | null;

  @Column(DataType.DATE)
  declare delivery_deadline_at: Date | null;

  @Column(DataType.DATE)
  declare review_deadline_at: Date | null;

  @Column(DataType.DATE)
  declare settled_at: Date | null;

  @Column({ type: DataType.DATE, defaultValue: DataType.NOW })
  declare created_at: Date;
}
