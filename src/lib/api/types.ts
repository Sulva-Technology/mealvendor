/**
 * Types derived from the Meal Direct backend OpenAPI spec (vendor surface).
 * Source: https://mealdirectbackend.onrender.com/docs
 * All monetary values are in kobo (₦1 = 100 kobo).
 */

// --- Auth ---
export interface AuthUser {
  id: string;
  email?: string;
  role?: string;
  [key: string]: unknown;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
  message?: string;
}

/** A user's membership in a vendor, with their role at that vendor. */
export interface VendorMembership {
  id: string;
  vendorId: string;
  campusId: string;
  vendorDisplayName: string;
  vendorSlug: string;
  role: 'owner' | 'staff';
  active: boolean;
}

/**
 * Role-aware session for the current user. Returned by `GET /v1/me` (NOT
 * `/auth/me`, which returns the generic auth user). Only the fields the vendor
 * portal reads are typed here.
 */
export interface MeSession {
  vendorMemberships: VendorMembership[];
}

export interface AcceptInviteBody {
  email: string;
  password: string;
  token: string;
  fullName?: string;
  redirectTo?: string;
}

// --- Orders ---
export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'confirmed'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'ready_for_pickup'
  | 'picked_up_by_rider'
  | 'out_for_delivery'
  | 'delivered'
  | 'completed'
  | 'administratively_completed'
  | 'cancelled'
  | 'disputed'
  | 'expired'
  | 'refunded';

export interface OrderSummary {
  id: string;
  orderNumber: string;
  customerId: string;
  campusId: string;
  vendorId: string;
  vendorDisplayName: string;
  serviceDate: string;
  deliverySlotId: string;
  deliverySlotName: string;
  /** Null for pickup orders (no delivery location). */
  locationId: string | null;
  locationName: string | null;
  roomNumber?: string | null;
  orderStatus: OrderStatus;
  deliveryMode: string;
  /** 'pickup' = customer collects from the vendor (no rider, no delivery fee). Absent on older API versions = delivery. */
  fulfillmentType?: 'delivery' | 'pickup';
  foodSubtotalKobo: number;
  deliveryFeeKobo: number;
  discountKobo: number;
  largeOrderSurchargeKobo: number;
  totalKobo: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string | null;
  deliveredAt?: string | null;
  confirmedAt?: string | null;
  scheduledAt?: string | null;
  specialNotes?: string | null;
  riderAssignmentStatus?: string | null;
  riderName?: string | null;
  riderContact?: string | null;
  assignedPickupTime?: string | null;
  handoffStatus?: string | null;
  handoffCode?: string | null;
  riderPickedUpAt?: string | null;
}

export interface OrderItem {
  id: string;
  menuItemId: string;
  itemName: string;
  unitType: string;
  unitPriceKobo: number;
  quantity: number;
  lineTotalKobo: number;
  soupOptionId?: string | null;
  soupName?: string | null;
}

export interface OrderDetail extends OrderSummary {
  items: OrderItem[];
  latestPayment?: Record<string, unknown> | null;
}

// --- Menu ---
export interface VendorMenuItem {
  id: string;
  vendorId: string;
  categoryId?: string | null;
  categoryName?: string | null;
  unitTypeId: string;
  unitCode: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  priceKobo: number;
  requiresSoup: boolean;
  active: boolean;
  prepTimeMinutes?: number | null;
  dailyQuantityLimit?: number | null;
  dietaryTags?: string[] | null;
  soldOut?: boolean | null;
  archivedAt?: string | null;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MenuCategory {
  id: string;
  vendorId: string;
  name: string;
  slug: string;
  active: boolean;
  displayOrder: number;
}

export interface UnitType {
  id: string;
  code: string;
  displayName: string;
  countsTowardSpoonLimit: boolean;
  triggersTakeawayFee: boolean;
  maxQuantity: number | null;
  active: boolean;
}

export interface MenuMetadata {
  categories: MenuCategory[];
  unitTypes: UnitType[];
}

export interface CreateMenuItemBody {
  categoryId?: string;
  unitTypeId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  priceKobo: number;
  requiresSoup?: boolean;
  displayOrder?: number;
}

export type UpdateMenuItemBody = Partial<CreateMenuItemBody>;

export interface CreateMenuCategoryBody {
  name: string;
  displayOrder?: number;
}

// --- Soup options (vendor-scoped, shared list reused by requiresSoup items) ---
export interface VendorSoupOption {
  id: string;
  vendorId: string;
  name: string;
  active: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVendorSoupOptionBody {
  name: string;
  displayOrder?: number;
}

export interface UpdateVendorSoupOptionBody {
  name?: string;
  active?: boolean;
  displayOrder?: number;
}

/** Allowed menu item image MIME types (jpeg/png/webp only, <= 5 MB). */
export type MenuItemImageContentType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface MenuItemImageUploadUrlBody {
  contentType: MenuItemImageContentType;
  sizeBytes: number;
}

export interface MenuItemImageUploadTarget {
  uploadUrl: string;
  token: string;
  key: string;
}

export interface ConfirmMenuItemImageBody {
  key: string;
}

export interface MenuItemSchedule {
  id?: string;
  deliverySlotId: string;
  dayOfWeek: number;
  available: boolean;
  validFrom?: string | null;
  validUntil?: string | null;
}

// --- Batches ---
export type BatchStatus =
  | 'open'
  | 'closed'
  | 'assigned'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface BatchSummary {
  id: string;
  campusId: string;
  vendorId: string;
  serviceDate: string;
  deliverySlotId: string;
  zoneId: string;
  batchNumber: string;
  status: BatchStatus;
  deliveryMode: string;
  orderCount: number;
  deliveryEarningsKobo: number;
  cutoffAt: string;
  pickupTime?: string | null;
  riderAssigned?: boolean | null;
  riderName?: string | null;
  handoffStatus?: string | null;
  handoffCode?: string | null;
  riderPickedUpAt?: string | null;
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BatchDetail extends BatchSummary {
  orders: OrderSummary[];
}

// --- Inventory ---
export interface InventoryAdjustment {
  id: string;
  inventoryId: string;
  adjustmentQuantity: number;
  reason: string;
  actorUserId?: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface VendorInventory {
  id: string;
  vendorId: string;
  menuItemId: string;
  menuItemName: string;
  categoryId?: string | null;
  categoryName?: string | null;
  unitTypeId: string;
  unitCode: string;
  serviceDate: string;
  deliverySlotId: string;
  deliverySlotName: string;
  quantityTotal: number;
  quantityReserved: number;
  quantitySold: number;
  quantityAdjusted: number;
  remainingQuantity: number;
  active: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  adjustments: InventoryAdjustment[];
}

export interface UpdateInventoryBody {
  quantityTotal: number;
  expectedVersion?: number;
}

export interface CreateAdjustmentBody {
  adjustmentQuantity: number;
  reason: string;
  metadata?: Record<string, unknown>;
}

// --- Settlements ---
export type SettlementStatus = 'draft' | 'approved' | 'paid' | 'cancelled';

export interface VendorWithdrawalBalance {
  availableKobo: number;
  pendingKobo: number;
  processingKobo: number;
  minimumKobo: number;
  holdMinutes: number;
  /** Fee taken from a withdrawal of the available balance (Paystack's transfer fee). */
  withdrawalFeeKobo: number;
  /** What reaches the bank: available minus the fee. */
  receiveKobo: number;
  /** Most withdrawable per day, in kobo. 0 means no cap. */
  dailyLimitKobo: number;
  /** Still allowed today under the cap; null when there is no cap. */
  dailyRemainingKobo: number | null;
  payoutAccountReady: boolean;
  enabled: boolean;
  canWithdraw: boolean;
}

export interface VendorWithdrawalResult {
  settlementId: string;
  amountKobo: number;
  status: 'pending' | 'success' | 'processing';
  reference: string | null;
}

export interface SettlementSummary {
  id: string;
  campusId: string;
  vendorId?: string | null;
  riderId?: string | null;
  settlementDate: string;
  status: SettlementStatus;
  grossFoodAmountKobo: number;
  deliveryEarningsKobo: number;
  commissionKobo?: number | null;
  serviceFeeKobo?: number | null;
  refundsKobo: number;
  adjustmentsKobo: number;
  payableKobo: number;
  nextExpectedPayoutDate?: string | null;
  adminNotes?: string | null;
  paidAt?: string | null;
  externalReference?: string | null;
  lineCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementOrderLine {
  id: string;
  orderId: string;
  orderNumber?: string | null;
  orderDate: string;
  itemTotalKobo: number;
  commissionKobo: number;
  refundsKobo: number;
  adjustmentsKobo: number;
  netPayableKobo: number;
  paymentStatus?: string | null;
}

export interface SettlementDetail extends SettlementSummary {
  orders?: SettlementOrderLine[];
}

// --- Reviews ---
export interface VendorReview {
  id: string;
  orderId: string;
  orderNumber?: string | null;
  menuItemId?: string | null;
  menuItemName?: string | null;
  vendorId?: string | null;
  deliveryBatchId?: string | null;
  foodRating?: number | null;
  vendorRating?: number | null;
  deliveryRating?: number | null;
  comment?: string | null;
  moderationStatus: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

// --- Notifications ---
export interface NotificationRecord {
  id: string;
  recipientUserId: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  title: string;
  body: string;
  linkPath?: string | null;
  readAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceTokenBody {
  /** FCM registration token for this device. */
  token: string;
  platform: 'web';
}

// --- Profile ---
export type DeliveryMode = 'meal_direct_rider' | 'vendor_delivery';

export interface VendorProfile {
  id: string;
  campusId: string;
  legalName: string;
  displayName: string;
  slug: string;
  description?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
  kitchenLocation?: string | null;
  status: 'pending' | 'approved' | 'suspended' | 'deactivated';
  active: boolean;
  defaultDeliveryMode: DeliveryMode;
  /** Vendor offers customer self-pickup (no delivery fee, no rider). Off by default. */
  pickupEnabled?: boolean;
  /** Where/how customers collect a pickup order. */
  pickupInstructions?: string | null;
  /** Daily pickup window, 24h "HH:MM" (Africa/Lagos). Both null = no stated hours. */
  pickupOpensAt?: string | null;
  pickupClosesAt?: string | null;
  /**
   * Vendor's own takeaway/packaging fee in kobo. `null` = no override → the
   * platform global default (₦200) applies. Must be ≤ the campus's
   * `maxServiceFeeKobo` ceiling (enforced backend-side).
   */
  serviceFeeKobo?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateVendorProfileBody {
  displayName?: string;
  description?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
  kitchenLocation?: string | null;
  defaultDeliveryMode?: DeliveryMode;
  pickupEnabled?: boolean;
  /** Max 500 chars; `null` clears. */
  pickupInstructions?: string | null;
  /** Send both together, or null for both to clear. Opening must be before closing. */
  pickupOpensAt?: string | null;
  pickupClosesAt?: string | null;
  /** ₦ takeaway fee in kobo; `null` clears the override (falls back to default). */
  serviceFeeKobo?: number | null;
}

/** Allowed logo MIME types (jpeg/png/webp only, ≤ 2 MB). */
export type LogoContentType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface LogoUploadUrlBody {
  contentType: LogoContentType;
  sizeBytes: number;
}

/** Signed-upload target returned by the backend. `uploadUrl` already carries the token. */
export interface LogoUploadTarget {
  uploadUrl: string;
  token: string;
  key: string;
}

export interface ConfirmLogoBody {
  key: string;
}

export interface VendorPayoutAccount {
  id: string;
  vendorId: string;
  paystackRecipientCode?: string | null;
  bankName: string;
  bankCode?: string | null;
  maskedAccountNumber: string;
  accountName: string;
  verifiedAt?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertPayoutAccountBody {
  bankName: string;
  bankCode?: string;
  accountName: string;
  accountNumber: string;
  paystackRecipientCode?: string;
}

// --- Delivery slots (campus-configured; read-only for vendors) ---
export interface DeliverySlot {
  id: string;
  campusId: string;
  name: string;
  deliveryTime: string;
  cutoffMinutes: number;
  active: boolean;
  displayOrder: number;
  orderingCutoffAt?: string | null;
  acceptingOrders?: boolean | null;
  createdAt: string;
  updatedAt: string;
}

// --- Availability ---
export interface AvailabilityEntry {
  id?: string;
  deliverySlotId: string;
  dayOfWeek: number;
  available: boolean;
  validFrom?: string | null;
  validUntil?: string | null;
}

export interface StoreAvailabilityState {
  acceptingOrders: boolean;
  state: 'open' | 'closed' | 'paused' | 'sold_out_today';
  pauseUntil?: string | null;
  cutoffTime?: string | null;
  maxOrdersPerDay?: number | null;
  unavailableDates?: string[];
  updatedAt?: string | null;
}

export interface UpdateStoreAvailabilityBody {
  acceptingOrders?: boolean;
  state?: StoreAvailabilityState['state'];
  pauseUntil?: string | null;
  cutoffTime?: string | null;
  maxOrdersPerDay?: number | null;
  unavailableDates?: string[];
}

export interface SupportIssueBody {
  category:
    | 'payment_order_mismatch'
    | 'rider_delay'
    | 'customer_issue'
    | 'inventory_problem'
    | 'wrong_order'
    | 'settlement_concern'
    | 'app_issue'
    | 'other';
  subjectType: 'order' | 'batch' | 'settlement' | 'inventory' | 'rider_handoff';
  subjectId: string;
  message: string;
}

export interface SupportIssue {
  id: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  category: SupportIssueBody['category'];
  subjectType: SupportIssueBody['subjectType'];
  subjectId: string;
  createdAt: string;
}

// --- Campuses (public directory) ---
export interface Campus {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  countryCode: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- Vendor onboarding ---
export interface VendorOnboardBody {
  campusId: string;
  legalName: string;
  displayName: string;
  phone?: string;
}

export interface VendorOnboardResult {
  vendor: VendorProfile;
  /** Backend signals the access token must be refreshed to pick up the new vendor_id. */
  tokenRefreshRequired?: boolean;
}

// --- Envelope ---
export interface ListEnvelope<T> {
  data: T[];
}
export interface ItemEnvelope<T> {
  data: T;
}

// --- Cloud printing (Star CloudPRNT) ---
export type PaperWidth = 32 | 42 | 48;
export type PrintJobStatus = 'pending' | 'printing' | 'printed' | 'failed' | 'cancelled';

export interface VendorPrinter {
  id: string;
  vendorId: string;
  name: string;
  macAddress: string;
  paperWidthChars: PaperWidth;
  lastSeenAt: string | null;
  lastStatusCode: string | null;
  /** Polled within the last 2 minutes. */
  online: boolean;
  createdAt: string;
}

export interface RegisterPrinterBody {
  name: string;
  macAddress: string;
  paperWidthChars?: PaperWidth;
}

/** serverUrl is only ever returned here — the vendor pastes it into the printer. */
export interface PrinterRegistration {
  printer: VendorPrinter;
  serverUrl: string;
}

export interface PrintJob {
  id: string;
  vendorId: string;
  orderId: string | null;
  orderNumber: string | null;
  kind: 'order' | 'test';
  status: PrintJobStatus;
  printAfter: string;
  attempts: number;
  printedAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export interface ReceiptView {
  receipt: Record<string, unknown> & { orderNumber: string };
  /** The ticket exactly as printed (48-column preview). */
  text: string;
}

/** GET /me/feature-flags — flag key → enabled for the caller. */
export type FeatureFlagMap = Record<string, boolean>;
