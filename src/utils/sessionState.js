const generation = (user) => user.sessionGeneration ?? 0;
const legacyCutoff = (user) => user.loggedOutAt?.getTime() ?? null;

exports.getSessionGeneration = generation;
// Missing values on accounts created before this release represent generation zero.
exports.sessionGenerationCondition = (user) => generation(user) === 0 ? { $in: [0, null] } : generation(user);

exports.sessionPayload = (user) => ({
  id: user._id,
  sessionGeneration: generation(user),
  sessionCutoff: legacyCutoff(user),
});

exports.isCurrentSession = (claims, user) => {
  const currentGeneration = generation(user);
  if (!Number.isSafeInteger(currentGeneration) || currentGeneration < 0 ||
      !Number.isFinite(claims?.iat)) return false;

  const hasGeneration = Object.hasOwn(claims, "sessionGeneration");
  const hasCutoff = Object.hasOwn(claims, "sessionCutoff");
  const cutoff = legacyCutoff(user);
  if (!hasGeneration && !hasCutoff) {
    // Pre-upgrade sessions keep the old check until this account is invalidated.
    return currentGeneration === 0 && (cutoff === null || cutoff / 1000 <= claims.iat);
  }

  // The cutoff snapshot also notices timestamp-only writes from old instances.
  return hasGeneration && hasCutoff && claims.sessionGeneration === currentGeneration &&
    claims.sessionCutoff === cutoff;
};

exports.sessionInvalidationUpdate = () => ({
  $set: { loggedOutAt: Date.now() },
  $inc: { sessionGeneration: 1 },
});

exports.invalidateDocumentSessions = (user) => {
  user.loggedOutAt = Date.now();
  user.$inc("sessionGeneration", 1);
};
