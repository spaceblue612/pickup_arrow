using UnityEngine;

namespace PickupArrow.Runtime
{
    internal sealed class HillWindmill
    {
        internal const float FlightDuration = 1.8f;
        private static readonly Color Timber = new Color32(106, 75, 47, 255);
        private static readonly Color Cloth = new Color32(240, 222, 178, 255);
        private static readonly Color Seam = new Color32(201, 174, 125, 255);
        private float angle = 42;
        private float lastPaint;

        internal static float DegreesPerSecond(bool sent, float sinceDispatch)
        {
            float power = sent ? Mathf.SmoothStep(0, 1, (sinceDispatch - FlightDuration) / 0.7f) : 0;
            return Mathf.Lerp(3f, 70f, power);
        }

        internal void Draw(Vector2 axle, Vector2 mailbox, float radius, bool sent, float sinceDispatch)
        {
            if (Event.current.type != EventType.Repaint) return;

            float now = Time.unscaledTime;
            float step = DegreesPerSecond(sent, sinceDispatch) * Mathf.Min(now - lastPaint, 0.08f);
            angle = Mathf.Repeat(angle + step, 360);
            lastPaint = now;

            Matrix4x4 previous = GUI.matrix;
            for (int i = 0; i < 4; i++)
            {
                GUI.matrix = previous * RotationAround(axle, angle + i * 90);
                DrawSail(axle, radius);
            }
            GUI.matrix = previous;
            float cap = radius * 0.11f;
            WindHillLanding.Rounded(new Rect(axle.x - cap / 2, axle.y - cap / 2, cap, cap), Timber, cap / 2);
            if (sent && sinceDispatch < FlightDuration) DrawFlight(mailbox, axle, sinceDispatch / FlightDuration);
        }

        private static void DrawSail(Vector2 axle, float radius)
        {
            var pole = new Rect(axle.x - radius * 0.018f, axle.y - radius, radius * 0.036f, radius);
            var sail = new Rect(axle.x + radius * 0.014f, axle.y - radius * 0.98f, radius * 0.26f, radius * 0.69f);
            WindHillLanding.Rounded(pole, Timber, 2);
            WindHillLanding.Rounded(sail, Timber, 2);
            WindHillLanding.Rounded(new Rect(sail.x + 2, sail.y + 2, sail.width - 4, sail.height - 4), Cloth, 1);
            for (int i = 1; i <= 3; i++)
                WindHillLanding.Rounded(new Rect(sail.x + 2, sail.y + i * sail.height / 4, sail.width - 4, 1.6f), Seam, 0);
        }

        private static void DrawFlight(Vector2 mailbox, Vector2 axle, float progress)
        {
            Vector2 start = mailbox + new Vector2(0, -22);
            Vector2 end = axle + new Vector2(62, -115);
            Vector2 point = Vector2.Lerp(start, end, progress);
            point.x += Mathf.Sin(progress * Mathf.PI * 2) * 60;
            point.y -= Mathf.Sin(progress * Mathf.PI) * 55;
            const float width = 46, height = 30;
            Rect envelope = new Rect(point.x - width / 2, point.y - height / 2, width, height);

            Matrix4x4 previous = GUI.matrix;
            GUI.matrix = previous * RotationAround(point, Mathf.Lerp(-24, 10, progress));
            WindHillLanding.Rounded(new Rect(envelope.x + 2, envelope.y + 3, width, height), new Color32(53, 47, 37, 125), 4);
            WindHillLanding.Rounded(envelope, WindHillLanding.Paper, 4);
            WindHillLanding.Rounded(new Rect(point.x - 5, point.y - 1, 10, 10), new Color32(170, 72, 48, 255), 5);
            GUI.matrix = previous;
        }

        private static Matrix4x4 RotationAround(Vector2 pivot, float degrees) =>
            Matrix4x4.Translate(pivot) * Matrix4x4.Rotate(Quaternion.Euler(0, 0, degrees)) * Matrix4x4.Translate(-pivot);
    }
}
