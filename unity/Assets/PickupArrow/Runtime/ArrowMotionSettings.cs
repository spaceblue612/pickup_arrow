using UnityEngine;

namespace PickupArrow.Runtime
{
    [DisallowMultipleComponent]
    [AddComponentMenu("Pickup Arrow/Arrow Motion Settings")]
    public sealed class ArrowMotionSettings : MonoBehaviour
    {
        public const float BaseDurationSeconds = 0.35f;

        [SerializeField, Range(0.1f, 5f)]
        [Tooltip("1 = 기존 속도(0.35초), 1.2 = 1.2배속(약 0.292초). 이동 중 변경해도 위치가 튀지 않고 새 배속을 적용합니다.")]
        private float speedMultiplier = 1.2f;

        public float SpeedMultiplier
        {
            get => Sanitize(speedMultiplier);
            set => speedMultiplier = Sanitize(value);
        }
        public float DurationSeconds => BaseDurationSeconds / SpeedMultiplier;
        public float AdvanceProgress(float progress, float deltaSeconds) =>
            Mathf.Clamp01(progress + Mathf.Max(0, deltaSeconds) / DurationSeconds);

        private static float Sanitize(float speed) => float.IsNaN(speed) || float.IsInfinity(speed) ? 1.2f : Mathf.Clamp(speed, 0.1f, 5f);
        private void OnValidate() { speedMultiplier = Sanitize(speedMultiplier); }
    }
}
