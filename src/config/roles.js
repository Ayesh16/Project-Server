// Role-based access control (BRD section 5).
//
// Code never checks "is this user an admin?". It checks "does this user's role
// grant permission X?". Changing what a role may do then means editing this
// one file, not hunting through every route.

export const ROLES = Object.freeze({
  BUYER: 'buyer',
  OWNER: 'owner',
  AGENT: 'agent',
  MODERATOR: 'moderator',
  SUPPORT: 'support',
  OPS_ADMIN: 'ops_admin',
  SUPER_ADMIN: 'super_admin',
});

// Roles a person may choose when signing up. Staff roles are created only by
// the create-admin script (and later by a super admin), never by self sign-up.
export const PUBLIC_ROLES = [ROLES.BUYER, ROLES.OWNER, ROLES.AGENT];
export const STAFF_ROLES = [ROLES.MODERATOR, ROLES.SUPPORT, ROLES.OPS_ADMIN, ROLES.SUPER_ADMIN];

export const PERMISSIONS = Object.freeze({
  PROFILE_MANAGE_OWN: 'profile:manage_own',
  // Close my own account (FR-036). Customers only: staff accounts are closed by
  // a super admin, so nobody can lock the team out of an area by leaving.
  ACCOUNT_CLOSE_OWN: 'account:close_own',
  FAVOURITE_MANAGE: 'favourite:manage',
  ENQUIRY_CREATE: 'enquiry:create',
  ENQUIRY_VIEW_OWN: 'enquiry:view_own',
  PROPERTY_CREATE: 'property:create',
  PROPERTY_MANAGE_OWN: 'property:manage_own',
  ENQUIRY_MANAGE_RECEIVED: 'enquiry:manage_received',
  MODERATION_REVIEW: 'moderation:review',
  REPORT_CREATE: 'report:create', // report a listing or a buyer to EstateHub
  REPORT_REVIEW: 'report:review',
  SUPPORT_CASE_MANAGE: 'support:case_manage',
  ADMIN_PORTAL: 'admin:portal', // may sign in to the admin app and see its dashboard
  USER_VIEW: 'user:view',
  USER_MANAGE: 'user:manage', // suspend / reactivate accounts
  CATALOG_MANAGE: 'catalog:manage', // categories, locations, options
  PACKAGE_MANAGE: 'package:manage',
  AUDIT_VIEW: 'audit:view',
  ADMIN_MANAGE: 'admin:manage',
});

const P = PERMISSIONS;
const BUYER_PERMS = [
  P.PROFILE_MANAGE_OWN, P.ACCOUNT_CLOSE_OWN, P.FAVOURITE_MANAGE, P.ENQUIRY_CREATE, P.ENQUIRY_VIEW_OWN, P.REPORT_CREATE,
];
const LISTER_PERMS = [
  P.PROFILE_MANAGE_OWN, P.ACCOUNT_CLOSE_OWN, P.PROPERTY_CREATE, P.PROPERTY_MANAGE_OWN, P.ENQUIRY_MANAGE_RECEIVED, P.REPORT_CREATE,
];

const ROLE_PERMISSIONS = {
  [ROLES.BUYER]: BUYER_PERMS,
  [ROLES.OWNER]: LISTER_PERMS,
  [ROLES.AGENT]: LISTER_PERMS,
  [ROLES.MODERATOR]: [P.PROFILE_MANAGE_OWN, P.ADMIN_PORTAL, P.MODERATION_REVIEW, P.REPORT_REVIEW],
  [ROLES.SUPPORT]: [P.PROFILE_MANAGE_OWN, P.ADMIN_PORTAL, P.SUPPORT_CASE_MANAGE, P.USER_VIEW],
  [ROLES.OPS_ADMIN]: [
    P.PROFILE_MANAGE_OWN, P.ADMIN_PORTAL, P.USER_VIEW, P.USER_MANAGE, P.CATALOG_MANAGE, P.PACKAGE_MANAGE, P.AUDIT_VIEW,
  ],
  // Everything except closing their own account (see ACCOUNT_CLOSE_OWN).
  [ROLES.SUPER_ADMIN]: Object.values(P).filter((p) => p !== P.ACCOUNT_CLOSE_OWN),
};

export function hasPermission(role, permission) {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] ?? [];
}
