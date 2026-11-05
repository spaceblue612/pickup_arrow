import { hash } from "../contracts/content-hash.mjs";
import {
  CRITERIA,
  CONFIG_BOUNDS,
  FEATURE_VERSION,
  validateRule,
  validatePolicy,
  checkConfig,
  measureFeatures,
  enumerateRecipes,
  predictRule,
  targetDistance,
} from "../contracts/placement-learning.mjs";
export function validateProfile(profile) {
  if (profile?.schemaVersion !== 1 || typeof profile.packageHash !== "string")
    throw Error("배치 프로필 계약 오류");
  const { packageHash, ...body } = profile;
  if (hash(body) !== packageHash)
    throw Error("프로필 내용이 검토한 해시와 다릅니다.");
  if (
    profile.featureVersion !== FEATURE_VERSION ||
    JSON.stringify(profile.criteria) !== JSON.stringify(CRITERIA)
  )
    throw Error("특징·평가 정의가 호환되지 않습니다.");
  validateRule(profile.predictionRule);
  validatePolicy(profile.placementPolicy);
  if (
    !profile.confirmApprovalId ||
    profile.validationReport?.verdict !== "pass" ||
    profile.validationReport.ruleHash !== profile.confirmedCandidateHash
  )
    throw Error("최종 확정·통과한 프로필이 아닙니다.");
  if (
    !Number.isInteger(profile.candidateLimit) ||
    profile.candidateLimit < 1 ||
    profile.candidateLimit > 32
  )
    throw Error("프로필 후보 한도 오류");
  if (
    !Array.isArray(profile.targets) ||
    profile.targets.length !== 4 ||
    profile.targets.some((v) => !Number.isInteger(v) || v < 1 || v > 5)
  )
    throw Error("검증 목표 오류");
  if (
    Object.keys(profile.supportedScope ?? {}).length !==
    Object.keys(CONFIG_BOUNDS).length
  )
    throw Error("프로필 지원 범위 오류");
  for (const [key, [min, max]] of Object.entries(CONFIG_BOUNDS)) {
    const r = profile.supportedScope[key];
    if (
      !Array.isArray(r) ||
      r.length !== 2 ||
      r.some((v) => !Number.isInteger(v)) ||
      r[0] < min ||
      r[1] > max ||
      r[0] > r[1]
    )
      throw Error("프로필 지원 범위 오류");
  }
  if (profile.supportedScope.minLength[0] > profile.supportedScope.maxLength[1])
    throw Error("프로필 길이 범위 오류");
  return profile;
}
export async function generateProfile(
  engine,
  profile,
  { seed, targets = profile.targets, signal, onAttempt = () => {} },
) {
  validateProfile(profile);
  if (JSON.stringify(targets) !== JSON.stringify(profile.targets))
    throw Error(
      "이 목표 조합은 아직 검증되지 않았습니다. 새 실험에서 검증해 주세요.",
    );
  const recipes = enumerateRecipes(
    profile.placementPolicy,
    targets,
    profile.supportedScope,
    profile.candidateLimit,
  );
  let selected = null,
    best = Infinity;
  const attempts = [];
  for (let i = 0; i < recipes.length; i++) {
    if (signal?.aborted) throw Error("생성을 취소했습니다.");
    const recipe = recipes[i],
      actualSeed = seed + i;
    let record;
    try {
      const result = await engine.generate(recipe, actualSeed, signal);
      if (
        result?.analysis?.has_complete_solution !== true ||
        !result.stage?.arrows?.length
      )
        throw Error(result?.error || "유효하고 해결 가능한 판 생성 실패");
      const features = measureFeatures(result.stage, result.analysis),
        scores = predictRule(profile.predictionRule, features),
        distance = targetDistance(scores, targets);
      if (!Number.isFinite(distance))
        throw Error("규칙이 이 판의 특징을 계산할 수 없습니다.");
      record = {
        seed: actualSeed,
        recipe,
        success: true,
        features,
        scores,
        distance,
      };
      if (!selected || distance < best) {
        selected = {
          stage: result.stage,
          features,
          scores,
          seed: actualSeed,
          recipe,
        };
        best = distance;
      }
    } catch (error) {
      record = {
        seed: actualSeed,
        recipe,
        success: false,
        error: error.message,
      };
      if (signal?.aborted) throw error;
    }
    attempts.push(record);
    await onAttempt(record);
  }
  if (!selected) throw Error("프로필 후보를 생성하지 못했습니다.");
  return {
    ...selected,
    attempts,
    targetMet:
      targetDistance(
        selected.scores,
        targets,
        profile.validationPolicy.tolerance,
      ) === 0,
  };
}
