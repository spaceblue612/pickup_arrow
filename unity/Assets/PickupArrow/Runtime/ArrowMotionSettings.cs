using UnityEngine;

namespace PickupArrow.Runtime
{
    [DisallowMultipleComponent]
    [AddComponentMenu("Pickup Arrow/Arrow Motion Settings")]
    public sealed class ArrowMotionSettings : MonoBehaviour
    {
        public const float BaseCellsPerSecond = 12f;

        [SerializeField, Range(0.1f, 5f)]
        [Tooltip("1 = 초당 12칸, 1.2 = 초당 14.4칸. 이동 중 배속을 변경할 수 있습니다.")]
        private float speedMultiplier = 1.2f;

        public float SpeedMultiplier
        {
            get => Sanitize(speedMultiplier);
            set => speedMultiplier = Sanitize(value);
        }
        public float AdvanceProgress(float progress, float deltaSeconds, float distance) =>
            distance <= 0 ? 1 : Mathf.Clamp01(progress + Mathf.Max(0, deltaSeconds) * BaseCellsPerSecond * SpeedMultiplier / distance);

        private static float Sanitize(float speed) => float.IsNaN(speed) || float.IsInfinity(speed) ? 1.2f : Mathf.Clamp(speed, 0.1f, 5f);
        private void OnValidate() { speedMultiplier = Sanitize(speedMultiplier); }
    }
}
