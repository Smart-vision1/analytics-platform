/**
 * Analytics — Master Database Contract
 * src/constants/dbConstants.js
 *
 * SINGLE SOURCE OF TRUTH for all DB field formats, table names,
 * column names, and normalization utilities.
 *
 * Schema version: May 2026 (post-Gemini relational hardening)
 * Production DB: Supabase (PostgreSQL)
 *
 * RULES:
 *  - Import this in any new file that reads/writes Supabase
 *  - NEVER import into LOCKED files:
 *      salesService.js, useSalesData.js, useSheetData.js,
 *      ConfigContext.jsx, DashboardPage.jsx, CentreLeaderboard.jsx,
 *      supabaseTargetService.js
 *  - NEVER hardcode FY strings, month arrays, or table names elsewhere
 *  - All DB writes MUST go through dbHelpers normalizers before query
 */

// ─────────────────────────────────────────────
// 1. FINANCIAL YEARS
//    DB canonical  : 'YY-YY'       e.g. '26-27'
//    UI display    : 'FY YY - YY'  e.g. 'FY 26 - 27'
//    targets.fy and sales.fy FK → financial_years.fy
//    ⚠️ targets table had bad data ('FY 26 - 27') — SQL cleanup required
// ─────────────────────────────────────────────
export const FINANCIAL_YEARS = ['24-25', '25-26', '26-27'];

// ─────────────────────────────────────────────
// 2. MONTHS
//    DB canonical: 3-letter title-case (Apr, May … Mar)
//    CHECK constraint on sales.month_name enforces exactly these values
//    FY order: Apr = Q1 start (Indian financial year)
// ─────────────────────────────────────────────
export const MONTHS = [
  'Apr', 'May', 'Jun',  // Q1
  'Jul', 'Aug', 'Sep',  // Q2
  'Oct', 'Nov', 'Dec',  // Q3
  'Jan', 'Feb', 'Mar',  // Q4
];

// ─────────────────────────────────────────────
// 3. QUARTERS
//    CHECK constraint on sales.quarter: 'Q1'|'Q2'|'Q3'|'Q4'
// ─────────────────────────────────────────────
export const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];

export const QUARTER_MONTHS = {
  Q1: ['Apr', 'May', 'Jun'],
  Q2: ['Jul', 'Aug', 'Sep'],
  Q3: ['Oct', 'Nov', 'Dec'],
  Q4: ['Jan', 'Feb', 'Mar'],
};

export const MONTH_TO_QUARTER = {
  Apr: 'Q1', May: 'Q1', Jun: 'Q1',
  Jul: 'Q2', Aug: 'Q2', Sep: 'Q2',
  Oct: 'Q3', Nov: 'Q3', Dec: 'Q3',
  Jan: 'Q4', Feb: 'Q4', Mar: 'Q4',
};

// ─────────────────────────────────────────────
// 4. ATTRIBUTION TYPES
//    CHECK + FK: sales.attribution_type → attribution_types.name
// ─────────────────────────────────────────────
export const ATTRIBUTION_TYPES = {
  COCO:   'COCO',
  FOFO:   'FOFO',
  ONLINE: 'Online',   // capital O, lowercase rest — exactly as in DB CHECK
};
export const ATTRIBUTION_TYPES_LIST = Object.values(ATTRIBUTION_TYPES);

// ─────────────────────────────────────────────
// 5. MODES
//    CHECK + FK: sales.mode → modes.name
// ─────────────────────────────────────────────
export const MODES = {
  HYBRID:  'Hybrid',
  OFFLINE: 'Offline',
  ONLINE:  'Online',
};
export const MODES_LIST = Object.values(MODES);

// ─────────────────────────────────────────────
// 6. CATEGORY TYPES
//    categories.category_type: 'Classroom' | 'Non-Classroom'
// ─────────────────────────────────────────────
export const CATEGORY_TYPES = {
  CLASSROOM:     'Classroom',
  NON_CLASSROOM: 'Non-Classroom',
};

// ─────────────────────────────────────────────
// 7. SOURCE TAGS
//    CHECK on sales.source_tag
// ─────────────────────────────────────────────
export const SOURCE_TAGS = {
  HISTORICAL:        'historical',
  SHEET_UPLOAD:      'sheet_upload',
  HO_SUPPORT_REVIEW: 'ho_support_staff_review',
  MANUAL_OVERRIDE:   'manual_override',
};

// ─────────────────────────────────────────────
// 8. TABLE NAMES (all production tables as of May 2026)
// ─────────────────────────────────────────────
export const TABLES = {
  // Fact tables
  SALES:               'sales',
  TARGETS:             'targets',

  // Dimension / reference tables
  CENTRES:             'centres',
  PRODUCTS:            'products',
  CATEGORIES:          'categories',
  FINANCIAL_YEARS:     'financial_years',
  MODES:               'modes',
  ATTRIBUTION_TYPES:   'attribution_types',
  CITY_GROUPS:         'city_groups',
  ROLES:               'roles',
  CENTRE_ALIASES:      'centre_aliases',

  // People tables
  APP_USERS:           'app_users',
  COUNSELLORS:         'counsellors',       // Created May 2026. Master of ALL counsellors.
                                             // sales.counsellor_email FK → counsellors.email
                                             // user_team_access.counsellor_email FK → here
  ONLINE_TEAMS:        'online_teams',      // Still used for PD→TL→Counsellor hierarchy display

  // Access control
  USER_CENTRE_ACCESS:  'user_centre_access',
  USER_PRODUCT_ACCESS: 'user_product_access',
  USER_TEAM_ACCESS:    'user_team_access',   // ⚠️ column is now counsellor_EMAIL not counsellor_ref

  // Audit tables
  TARGET_CHANGE_LOG:   'target_change_log',
  USER_CHANGE_LOG:     'user_change_log',
  SALE_OVERRIDES:      'sale_overrides',
  SYSTEM_LOGS:         'system_logs',        // Created May 2026. Auto-purged every 2 months.

  // Data pipeline
  RAW_UPLOADS:         'raw_uploads',
  ATTRIBUTION_EXCEPT:  'attribution_exceptions',
  CATEGORY_QUEUE:      'category_review_queue',
};

// ─────────────────────────────────────────────
// 9. COLUMN SCHEMAS
//    Use these in Supabase queries — never type column names by hand
// ─────────────────────────────────────────────
export const SCHEMA = {

  SALES: {
    ID:               'id',
    PACKAGE_ID:       'package_id',
    SALE_DATE:        'sale_date',
    FY:               'fy',                 // FK → financial_years.fy ('24-25' format)
    QUARTER:          'quarter',            // CHECK: Q1|Q2|Q3|Q4
    MONTH:            'month_name',         // ⚠️ 'month_name' NOT 'month'
    ATTRIBUTION_TYPE: 'attribution_type',   // CHECK + FK → attribution_types.name
    CENTRE:           'centre_name',        // FK → centres.name (null for Online)
    ONLINE_TEAM:      'online_team',        // null for offline
    CITY_GROUP:       'city_group',
    COUNSELLOR_EMAIL: 'counsellor_email',   // FK → counsellors.email
    COUNSELLOR_REF:   'counsellor_ref',     // legacy ref string (no FK)
    STUDENT_ID:       'student_user_id',
    STUDENT_NAME:     'student_name',
    PRODUCT:          'product',            // FK → products.product_name
    CATEGORY:         'category',           // FK → categories.name
    EXAM_YEAR:        'exam_year',
    MODE:             'mode',               // CHECK + FK → modes.name
    COURSE_NAME:      'course_name',
    REVENUE:          'revenue',
    IS_ADMISSION:     'is_admission',
    SOURCE_TAG:       'source_tag',         // CHECK constraint
    IS_OVERRIDDEN:    'is_overridden',
    TOTAL_RECEIVED:   'total_amount_received',
    CREATED_AT:       'created_at',
  },

  TARGETS: {
    ID:         'id',
    FY:         'fy',           // FK → financial_years.fy ⚠️ MUST be '26-27' format
    MONTH:      'month',        // ⚠️ 'month' NOT 'month_name' (different from SALES!)
    CENTRE:     'centre',       // FK → centres.name  ⚠️ 'centre' NOT 'centre_name'
    PRODUCT:    'product',      // FK → products.product_name
    AMOUNT:     'target_amount',
    IS_LOCKED:  'is_locked',
    UPDATED_BY: 'updated_by',
    UPDATED_AT: 'updated_at',
    CHANNEL:    'channel',
    // Upsert conflict key: 'fy,month,centre,product'
  },

  TARGET_CHANGE_LOG: {
    ID:         'id',
    FY:         'fy',
    MONTH:      'month',
    CENTRE:     'centre',
    PRODUCT:    'product',
    OLD_VALUE:  'old_value',    // ⚠️ NOT 'old_target'
    NEW_VALUE:  'new_value',    // ⚠️ NOT 'new_target'
    CHANGED_BY: 'changed_by',  // FK → app_users.email — MUST be a valid user
    NOTE:       'note',
    CHANGED_AT: 'changed_at',
  },

  COUNSELLORS: {
    // Master table for ALL counsellors (offline + online + support staff)
    // Created May 2026 by Gemini DB hardening
    ID:              'id',
    EMAIL:           'email',
    NAME:            'counsellor_name',
    CENTRE_NAME:     'centre_name',      // FK → centres.name (null for online)
    ONLINE_TEAM:     'online_team',      // null for offline counsellors
    IS_SUPPORT_TEAM: 'is_support_team',  // TRUE = HO batch-switch staff (not real counsellors)
    IS_TEAM_LEAD:    'is_team_lead',
    IS_ACTIVE:       'is_active',
    CREATED_AT:      'created_at',
  },

  SALE_OVERRIDES: {
    ID:               'id',
    SALE_ID:          'sale_id',                  // FK → sales.id
    ORIG_CENTRE:      'original_centre_name',
    ORIG_ONLINE_TEAM: 'original_online_team',
    ORIG_ATTRIBUTION: 'original_attribution_type',
    NEW_CENTRE:       'new_centre_name',
    NEW_ONLINE_TEAM:  'new_online_team',
    NEW_ATTRIBUTION:  'new_attribution_type',
    REASON:           'reason',                   // NOT NULL — mandatory
    OVERRIDDEN_BY:    'overridden_by',             // FK → app_users.email
    CREATED_AT:       'created_at',
  },

  CENTRES: {
    ID:          'id',
    NAME:        'name',
    IS_ACTIVE:   'is_active',
    CENTRE_TYPE: 'centre_type',   // 'COCO' or 'FOFO'
    CITY:        'city',
    CITY_GROUP:  'city_group',
    ZONE:        'zone',
  },

  PRODUCTS: {
    ID:        'id',
    NAME:      'product_name',
    IS_ACTIVE: 'is_active',
    CHANNEL:   'channel',         // 'offline' or 'online'
  },

  FINANCIAL_YEARS: {
    ID:           'id',
    FY:           'fy',           // canonical: '24-25', '25-26', '26-27'
    DISPLAY_NAME: 'display_name', // 'FY 24 - 25' etc.
    IS_ACTIVE:    'is_active',
    IS_CURRENT:   'is_current',
    START_DATE:   'start_date',
    END_DATE:     'end_date',
  },

  APP_USERS: {
    ID:                'id',
    EMAIL:             'email',
    FULL_NAME:         'full_name',
    ROLE:              'role',
    ROLE_NAME:         'role_name',         // FK → roles.name
    IS_ACTIVE:         'is_active',
    CHANNEL_TYPE:      'channel_type',      // 'offline' | 'online' | null (all)
    ASSIGNED_CENTRES:  'assigned_centres',  // text[]
    ASSIGNED_PRODUCTS: 'assigned_products', // text[]
    ASSIGNED_PAGES:    'assigned_pages',    // text[]
  },

  USER_TEAM_ACCESS: {
    ID:               'id',
    USER_EMAIL:       'user_email',        // FK → app_users.email
    COUNSELLOR_EMAIL: 'counsellor_email',  // FK → counsellors.email
    // ⚠️ BREAKING CHANGE from old schema: was 'counsellor_ref', now 'counsellor_email'
  },

  SYSTEM_LOGS: {
    ID:          'id',
    USER_EMAIL:  'user_email',  // FK → app_users.email
    ACTION_TYPE: 'action_type',
    PAGE_URL:    'page_url',
    DETAILS:     'details',     // jsonb
    CREATED_AT:  'created_at',
  },
};

// ─────────────────────────────────────────────
// 10. FK CONSTRAINT REFERENCE
//     Violations throw PostgreSQL FK errors at runtime
//     ⚠️ = new FK added by May 2026 hardening
// ─────────────────────────────────────────────
export const FK_MAP = {
  'sales.fy':                        'financial_years.fy',        // ⚠️ NEW
  'sales.centre_name':               'centres.name',              // ⚠️ NEW
  'sales.product':                   'products.product_name',     // ⚠️ NEW
  'sales.category':                  'categories.name',           // ⚠️ NEW
  'sales.attribution_type':          'attribution_types.name',    // ⚠️ NEW
  'sales.mode':                      'modes.name',                // ⚠️ NEW
  'sales.counsellor_email':          'counsellors.email',         // ⚠️ NEW
  'targets.fy':                      'financial_years.fy',        // ⚠️ NEW — old data breaking
  'targets.centre':                  'centres.name',              // ⚠️ NEW
  'targets.product':                 'products.product_name',     // ⚠️ NEW
  'target_change_log.changed_by':    'app_users.email',           // ⚠️ NEW
  'sale_overrides.sale_id':          'sales.id',
  'sale_overrides.overridden_by':    'app_users.email',           // ⚠️ NEW
  'app_users.role_name':             'roles.name',                // ⚠️ NEW
  'user_centre_access.centre_name':  'centres.name',              // ⚠️ NEW
  'user_product_access.product_name':'products.product_name',     // ⚠️ NEW
  'user_team_access.counsellor_email':'counsellors.email',        // ⚠️ NEW (was counsellor_ref)
  'counsellors.centre_name':         'centres.name',
  'city_groups.centre_name':         'centres.name',              // ⚠️ NEW
  'centre_aliases.canonical_name':   'centres.name',              // ⚠️ NEW
  'system_logs.user_email':          'app_users.email',
};

// ─────────────────────────────────────────────
// 11. BUSINESS CONSTANTS
// ─────────────────────────────────────────────
export const BUSINESS = {
  // Revenue = total always (classroom + non-classroom)
  // Admissions = classroom count only
  // ARPU = total revenue ÷ classroom admissions
  ARPU_FORMULA: 'total_revenue / classroom_admissions',

  // HO batch-switch staff — NOT counsellors, NOT online team
  // Their sales appear in sales report under DELHI/NAVIMUMBAI
  // Must be manually reassigned to offline centres via Admin Panel
  HO_SUPPORT_STAFF_REFS: ['Staff A', 'Staff B', 'Staff C', 'Staff D', 'Staff E'],

  // Supabase pagination limit — DO NOT CHANGE
  SALES_PAGE_SIZE: 1000,

  // system_logs auto-purge interval (pg_cron job)
  LOG_RETENTION_MONTHS: 2,
};

// ─────────────────────────────────────────────
// 12. NORMALIZATION HELPERS
//     Run all user input through these before any DB write
// ─────────────────────────────────────────────
export const dbHelpers = {

  /**
   * Any FY variant → canonical DB format 'YY-YY'
   * 'FY 26 - 27' → '26-27'
   * '26 - 27'    → '26-27'
   * '26-27'      → '26-27' (no-op)
   */
  toDbFy: (val) => {
    if (!val) return '';
    return val
      .toString()
      .replace(/FY\s*/i, '')      // strip 'FY ' prefix (case-insensitive)
      .replace(/\s*-\s*/g, '-')   // normalize spaces around dash
      .trim();
  },

  /**
   * DB canonical FY → UI display label
   * '26-27' → 'FY 26 - 27'
   */
  toDisplayFy: (val) => {
    if (!val) return '';
    const parts = val.toString().split('-');
    if (parts.length !== 2) return val;
    return `FY ${parts[0]} - ${parts[1]}`;
  },

  /**
   * Any month string → 3-letter title-case
   * 'April' → 'Apr'  |  'MARCH' → 'Mar'  |  'apr' → 'Apr'
   */
  toDbMonth: (val) => {
    if (!val) return '';
    const s = val.toString().trim();
    return s.charAt(0).toUpperCase() + s.slice(1, 3).toLowerCase();
  },

  /** 'Jul' → 'Q2' */
  monthToQuarter: (month) => MONTH_TO_QUARTER[month] || null,

  /**
   * Revenue number → Indian display format
   * 9300000  → '₹93.0 L'
   * 12700000 → '₹1.27 Cr'
   */
  toDisplayRevenue: (val) => {
    if (val === null || val === undefined || isNaN(val)) return '—';
    const lakhs = val / 100000;
    if (lakhs >= 100) return `₹${(val / 10000000).toFixed(2)} Cr`;
    return `₹${lakhs.toFixed(1)} L`;
  },

  /**
   * Validate value against allowed enum — throws on violation
   * validateEnum('COCO', ATTRIBUTION_TYPES_LIST, 'attribution_type')
   */
  validateEnum: (value, allowedList, fieldName = 'field') => {
    if (!allowedList.includes(value)) {
      throw new Error(
        `Invalid ${fieldName}: "${value}". Allowed: ${allowedList.join(', ')}`
      );
    }
    return value;
  },
};

// ─────────────────────────────────────────────
// USAGE EXAMPLES
// ─────────────────────────────────────────────
/**
 * IMPORT:
 *   import { TABLES, SCHEMA, dbHelpers, MONTHS } from '@/constants/dbConstants';
 *
 * READ TARGETS:
 *   const { data } = await supabase
 *     .from(TABLES.TARGETS)
 *     .select('*')
 *     .eq(SCHEMA.TARGETS.FY, dbHelpers.toDbFy(selectedFY))
 *     .eq(SCHEMA.TARGETS.MONTH, selectedMonth);
 *
 * UPSERT TARGET:
 *   await supabase.from(TABLES.TARGETS).upsert([{
 *     [SCHEMA.TARGETS.FY]:      dbHelpers.toDbFy(fy),
 *     [SCHEMA.TARGETS.MONTH]:   dbHelpers.toDbMonth(month),
 *     [SCHEMA.TARGETS.CENTRE]:  centre,
 *     [SCHEMA.TARGETS.PRODUCT]: product,
 *     [SCHEMA.TARGETS.AMOUNT]:  amount,
 *   }], { onConflict: 'fy,month,centre,product' });
 *
 * INSERT CHANGE LOG:
 *   await supabase.from(TABLES.TARGET_CHANGE_LOG).insert([{
 *     [SCHEMA.TARGET_CHANGE_LOG.FY]:         dbHelpers.toDbFy(fy),
 *     [SCHEMA.TARGET_CHANGE_LOG.MONTH]:      month,
 *     [SCHEMA.TARGET_CHANGE_LOG.CENTRE]:     centre,
 *     [SCHEMA.TARGET_CHANGE_LOG.PRODUCT]:    product,
 *     [SCHEMA.TARGET_CHANGE_LOG.OLD_VALUE]:  oldAmount,
 *     [SCHEMA.TARGET_CHANGE_LOG.NEW_VALUE]:  newAmount,
 *     [SCHEMA.TARGET_CHANGE_LOG.CHANGED_BY]: user?.email, // must exist in app_users
 *   }]);
 *
 * DISPLAY:
 *   {dbHelpers.toDisplayFy('26-27')}            → 'FY 26 - 27'
 *   {dbHelpers.toDisplayRevenue(9300000)}        → '₹93.0 L'
 */