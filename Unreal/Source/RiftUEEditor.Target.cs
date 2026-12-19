using UnrealBuildTool;
public class RiftUEEditorTarget : TargetRules {
    public RiftUEEditorTarget(TargetInfo target) : base(target) {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("RiftUE");
    }
}
