// Interpret only known codes. Never display the provider's raw message or credentials.
export function providerHttpError(status, result) {
  const code = result?.error?.code,
    type = result?.error?.type;
  const quota = {
    credit_balance_exhausted:
      "API 크레딧 잔액이 없습니다. 공급자의 Billing에서 API 잔액을 확인해 주세요.",
    organization_spend_limit_exceeded:
      "조직의 API 지출 한도에 도달했습니다. 조직의 Limits 설정을 확인해 주세요.",
    project_spend_limit_exceeded:
      "프로젝트의 API 지출 한도에 도달했습니다. 프로젝트의 Limits 설정을 확인해 주세요.",
    organization_usage_limit_exceeded:
      "조직의 API 사용 한도에 도달했습니다. 공급자의 Limits에서 한도 상향 가능 여부를 확인해 주세요.",
    insufficient_quota:
      "API 잔액 또는 사용 한도가 부족합니다. 공급자의 Billing과 Limits를 확인해 주세요.",
  };
  let message,
    retryable = status === 429 || status >= 500;
  if (status === 429) {
    if (Object.hasOwn(quota, code)) {
      message = quota[code];
      retryable = false;
    } else if (type === "insufficient_quota") {
      message = quota.insufficient_quota;
      retryable = false;
    } else if (
      ["rate_limit_exceeded", "slow_down"].includes(code) ||
      type === "rate_limit_error"
    )
      message =
        "API 호출 속도 한도에 도달했습니다. 잠시 기다린 뒤 연결 검사를 다시 진행해 주세요.";
    else
      message =
        "API 잔액·사용 한도 또는 호출 속도 제한입니다. 공급자의 Billing과 Limits를 확인해 주세요.";
  } else if (status === 401)
    message =
      "API 인증에 실패했습니다. 트래킹 ID가 아닌 Secret Key 전체를 입력했는지 확인해 주세요.";
  else message = "연결 설정과 API 사용 한도를 확인해 주세요.";
  const error = new Error(
    `LLM 요청이 실패했습니다 (HTTP ${status}). ${message}`,
  );
  error.status = status;
  error.retryable = retryable;
  return error;
}
