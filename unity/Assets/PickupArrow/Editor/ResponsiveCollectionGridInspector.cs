using PickupArrow.Runtime;
using UnityEditor;

namespace PickupArrow.Editor
{
    [CustomEditor(typeof(ResponsiveCollectionGrid))]
    public sealed class ResponsiveCollectionGridInspector : UnityEditor.Editor
    {
        public override void OnInspectorGUI()
        {
            serializedObject.Update();
            DrawPropertiesExcluding(serializedObject, "m_Script", "m_CellSize", "m_Constraint", "m_ConstraintCount");
            if (serializedObject.ApplyModifiedProperties()) ((ResponsiveCollectionGrid)target).Refresh();
            EditorGUILayout.HelpBox("칸 너비와 열 수는 부모 영역에 맞춰 자동 계산됩니다.", MessageType.Info);
        }
    }
}
