/**
 * The only shape in which a user leaves the API about themself. An explicit
 * allowlist: new schema fields (passwordHash, suspendedReason, ...) are never
 * exposed by accident (NFR-S1, CLAUDE.md "explicit response serializers").
 */
export function toSelfUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}
