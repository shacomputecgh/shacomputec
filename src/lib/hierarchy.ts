import type { Role, User } from "./types";

/**
 * Super admin chain, highest first:
 * Regional controls District, District controls Circuit,
 * Circuit controls School IT, School IT controls Head Teacher.
 */
export const HIERARCHY: Role[] = ["regional", "district", "circuit", "it", "head"];

export type SeniorRole = "regional" | "district" | "circuit" | "it";

export function isSeniorRole(role: Role | undefined): role is SeniorRole {
  return role === "regional" || role === "district" || role === "circuit" || role === "it";
}

export function isHierarchyRole(role: Role): boolean {
  return HIERARCHY.includes(role);
}

export const LEVEL_TITLE: Record<string, string> = {
  regional: "Regional Super Admin",
  district: "District Super Admin",
  circuit: "Circuit Super Admin",
  it: "School IT Super Admin",
  head: "Head Teacher",
  admin: "School Administrator",
  teacher: "Teacher",
  developer: "System Developer",
};

/** The role this account controls directly. */
export function controlledRole(role: Role): Role | null {
  if (role === "regional") return "district";
  if (role === "district") return "circuit";
  if (role === "circuit") return "it";
  if (role === "it") return "head";
  if (role === "developer") return "regional";
  return null;
}

/** True when `manager` may create, edit, reset or remove `target`. */
export function canControl(manager: User, target: User): boolean {
  if (manager.role === "developer") return isHierarchyRole(target.role);
  if (target.id === manager.id) return false;
  if (!isSeniorRole(manager.role)) return false;
  if (controlledRole(manager.role) !== target.role) return false;
  return target.supervisorId === manager.id;
}

/** Accounts directly below this manager. */
export function childrenOf(users: User[], managerId: string): User[] {
  return users.filter((u) => u.supervisorId === managerId && isHierarchyRole(u.role));
}

/** Every account below this manager, at any depth. */
export function descendantsOf(users: User[], managerId: string): User[] {
  const out: User[] = [];
  const queue = [managerId];
  const seen = new Set(queue);
  while (queue.length) {
    const id = queue.shift() as string;
    for (const u of users) {
      if (u.supervisorId === id && !seen.has(u.id) && isHierarchyRole(u.role)) {
        seen.add(u.id);
        out.push(u);
        queue.push(u.id);
      }
    }
  }
  return out;
}

/** A short line that shows the area of an account. */
export function areaOf(user: User): string {
  const parts = [user.school, user.circuit, user.district, user.region].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
}
