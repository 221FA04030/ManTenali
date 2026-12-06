/**
 * What to SHOW to whom. Display only: the server checks every permission
 * again from the role it stores (modules/access on the server), so hiding a
 * button here is a courtesy, never the protection.
 */
export const can = (user, permission) => Boolean(user && user.status !== 'blocked' && user.permissions?.includes(permission));

/** Any staff permission at all: may open the admin area. */
export const isStaff = (user) => Boolean(user && user.status !== 'blocked' && user.permissions?.length);

/** True if the user holds at least one of the permissions. */
export const canAny = (user, permissions) => permissions.some((p) => can(user, p));
